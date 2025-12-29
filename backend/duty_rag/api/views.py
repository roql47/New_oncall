"""
Async API Views for Hospital Duty RAG System.
All views are implemented as async for non-blocking I/O.
"""
import logging
import jwt
import hashlib
from datetime import datetime, timedelta
from typing import Any
from functools import wraps

from django.utils import timezone
from django.conf import settings
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from adrf.views import APIView as AsyncAPIView

from duty_rag.models import QueryLog, IngestionLog, DutyRecord, Department, TimeSlot, Doctor, PAMapping
from duty_rag.rag.chain import get_rag_chain
from .serializers import (
    QueryRequestSerializer,
    QueryResponseSerializer,
    StatusResponseSerializer,
    ReloadResponseSerializer,
    QueryHistorySerializer,
    DutyRecordSerializer,
    DutyRecordCreateSerializer,
    DutyBulkCreateSerializer,
    DoctorSerializer,
    DoctorCreateSerializer,
    PAMappingSerializer,
    PAMappingCreateSerializer,
)

logger = logging.getLogger(__name__)


def verify_admin_token(request):
    """JWT 토큰 검증"""
    auth_header = request.headers.get('Authorization', '')
    if not auth_header.startswith('Bearer '):
        return False, 'No token provided'
    
    token = auth_header[7:]  # 'Bearer ' 제거
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=['HS256'])
        if payload.get('role') != 'admin':
            return False, 'Not admin'
        return True, payload
    except jwt.ExpiredSignatureError:
        return False, 'Token expired'
    except jwt.InvalidTokenError:
        return False, 'Invalid token'


def admin_required(view_func):
    """관리자 권한 필요 데코레이터 (동기)"""
    @wraps(view_func)
    def wrapper(self, request, *args, **kwargs):
        is_valid, result = verify_admin_token(request)
        if not is_valid:
            return Response(
                {'error': '관리자 권한이 필요합니다.', 'detail': result},
                status=status.HTTP_401_UNAUTHORIZED
            )
        return view_func(self, request, *args, **kwargs)
    return wrapper


def async_admin_required(view_func):
    """관리자 권한 필요 데코레이터 (비동기)"""
    @wraps(view_func)
    async def wrapper(self, request, *args, **kwargs):
        is_valid, result = verify_admin_token(request)
        if not is_valid:
            return Response(
                {'error': '관리자 권한이 필요합니다.', 'detail': result},
                status=status.HTTP_401_UNAUTHORIZED
            )
        return await view_func(self, request, *args, **kwargs)
    return wrapper


def hash_password(password: str) -> str:
    """프론트엔드와 동일한 방식으로 비밀번호 해시"""
    salted = password + '_oncall_salt_2025'
    return hashlib.sha256(salted.encode()).hexdigest()


class AdminLoginView(APIView):
    """
    POST /api/auth/login
    관리자 로그인 API - JWT 토큰 발급
    """
    
    def post(self, request):
        password = request.data.get('password', '')
        
        # 서버의 비밀번호도 해시해서 비교
        expected_hash = hash_password(settings.ADMIN_PASSWORD)
        
        if password != expected_hash:
            return Response(
                {'success': False, 'error': '비밀번호가 일치하지 않습니다.'},
                status=status.HTTP_401_UNAUTHORIZED
            )
        
        # JWT 토큰 생성
        payload = {
            'role': 'admin',
            'iat': datetime.utcnow(),
            'exp': datetime.utcnow() + timedelta(hours=settings.JWT_EXPIRATION_HOURS),
        }
        token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm='HS256')
        
        return Response({
            'success': True,
            'token': token,
            'expires_in': settings.JWT_EXPIRATION_HOURS * 3600,  # seconds
            'message': '관리자 권한이 부여되었습니다.',
        })


class AdminVerifyView(APIView):
    """
    GET /api/auth/verify
    JWT 토큰 검증 API
    """
    
    def get(self, request):
        is_valid, result = verify_admin_token(request)
        
        if is_valid:
            return Response({
                'valid': True,
                'role': 'admin',
            })
        else:
            return Response({
                'valid': False,
                'error': result,
            }, status=status.HTTP_401_UNAUTHORIZED)


class QueryView(AsyncAPIView):
    """
    POST /api/query
    
    RAG 기반 당직표 질의 API
    비동기 병렬 검색 후 Gemini 모델로 응답 생성
    """

    async def post(self, request) -> Response:
        """질문에 대한 답변을 생성합니다."""
        serializer = QueryRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {'error': serializer.errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        query = serializer.validated_data['query']
        logger.info(f"Received query: {query}")

        try:
            from asgiref.sync import sync_to_async
            
            # 파라미터 가져오기
            session_id = serializer.validated_data.get('session_id', 'default')
            current_time = serializer.validated_data.get('current_time', '')
            current_date = serializer.validated_data.get('current_date', '')
            
            # 모든 동기 작업을 하나의 함수로 묶어서 실행
            @sync_to_async
            def run_query_sync():
                rag_chain = get_rag_chain()
                logger.info(f"RAG Status: ready={rag_chain.is_ready()}")
                
                if not rag_chain.is_ready():
                    return None
                
                return rag_chain.query(
                    query, 
                    session_id=session_id,
                    current_time=current_time,
                    current_date=current_date
                )
            
            result = await run_query_sync()
            
            if result is None:
                return Response(
                    {
                        'success': False,
                        'answer': '시스템이 아직 준비되지 않았습니다.',
                        'sources': [],
                        'processing_time': 0,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )

            # 질의 로그 저장 (비동기 ORM 사용)
            from asgiref.sync import sync_to_async

            @sync_to_async
            def save_query_log():
                return QueryLog.objects.create(
                    query=query,
                    response=result['answer'],
                    retrieved_chunks=[s for s in result['sources']],
                    processing_time=result['processing_time'],
                )

            await save_query_log()

            response_serializer = QueryResponseSerializer(data=result)
            if response_serializer.is_valid():
                return Response(response_serializer.validated_data)
            return Response(result)

        except Exception as e:
            logger.error(f"Query error: {e}")
            return Response(
                {
                    'success': False,
                    'answer': f'서버 오류가 발생했습니다: {str(e)}',
                    'sources': [],
                    'processing_time': 0,
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class QueryStreamView(APIView):
    """
    POST /api/query/stream
    
    스트리밍 RAG 응답 API (Server-Sent Events)
    LLM 응답을 실시간으로 스트리밍
    """

    def post(self, request):
        """스트리밍 방식으로 질문에 대한 답변을 생성합니다."""
        from django.http import StreamingHttpResponse
        import json
        import time
        
        serializer = QueryRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {'error': serializer.errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        query = serializer.validated_data['query']
        session_id = serializer.validated_data.get('session_id', 'default')
        current_time = serializer.validated_data.get('current_time', '')
        current_date = serializer.validated_data.get('current_date', '')
        
        logger.info(f"Streaming query: {query}")

        def event_stream():
            start_time = time.time()
            pipeline_times = {}
            
            logger.info(f"=" * 60)
            logger.info(f"[STREAM PIPELINE START] 쿼리: {query[:50]}...")
            
            try:
                rag_chain = get_rag_chain()
                
                # 클라이언트 시간 설정
                rag_chain._client_time = current_time
                rag_chain._client_date = current_date
                
                # 1. 질문 분석
                step_start = time.time()
                params = rag_chain._analyze_query(query, session_id)
                pipeline_times['1_query_analysis'] = time.time() - step_start
                logger.info(f"[STREAM STEP 1] 질문 분석: {pipeline_times['1_query_analysis']:.3f}초")
                logger.info(f"Stream query analysis: {params}")
                
                # 2. DB 조회
                step_start = time.time()
                duties = rag_chain._query_database(params)
                pipeline_times['2_db_query'] = time.time() - step_start
                logger.info(f"[STREAM STEP 2] DB 조회: {pipeline_times['2_db_query']:.3f}초 (결과: {len(duties)}건)")
                
                # 3. 벡터 검색 (필요시)
                step_start = time.time()
                query_type = params.get('query_type', 'duty')
                is_location_q = rag_chain._is_location_question(query)
                
                should_vector_search = (
                    query_type == 'phonebook' or
                    (query_type == 'duty' and len(duties) == 0) or
                    is_location_q
                )
                
                if should_vector_search:
                    vector_results = rag_chain._search_phonebook_vector(query, top_k=5)
                    if vector_results:
                        if len(duties) == 0 or is_location_q:
                            duties = vector_results if len(duties) == 0 else vector_results + duties
                        else:
                            duties.extend(vector_results)
                
                pipeline_times['3_vector_search'] = time.time() - step_start
                logger.info(f"[STREAM STEP 3] 벡터 검색: {pipeline_times['3_vector_search']:.3f}초 (수행: {should_vector_search})")
                
                # 4. 스트리밍 응답 생성
                step_start = time.time()
                first_chunk_time = None
                full_response = ""
                chunk_count = 0
                
                for chunk in rag_chain.stream_response(query, duties):
                    if first_chunk_time is None:
                        first_chunk_time = time.time() - step_start
                        pipeline_times['4_ttft'] = first_chunk_time
                        logger.info(f"[STREAM STEP 4] TTFT (첫 토큰): {first_chunk_time:.3f}초")
                    
                    full_response += chunk
                    chunk_count += 1
                    yield f"data: {json.dumps({'chunk': chunk}, ensure_ascii=False)}\n\n"
                
                pipeline_times['4_response_generation'] = time.time() - step_start
                logger.info(f"[STREAM STEP 4] 응답 생성 완료: {pipeline_times['4_response_generation']:.3f}초 (청크: {chunk_count}개)")
                
                # 5. 완료 신호 및 메타데이터
                processing_time = time.time() - start_time
                pipeline_times['total'] = processing_time
                
                # 대화 기록 저장
                step_start = time.time()
                rag_chain._add_to_history(session_id, query, full_response)
                pipeline_times['5_history_save'] = time.time() - step_start
                logger.info(f"[STREAM STEP 5] 대화 기록 저장: {pipeline_times['5_history_save']:.3f}초")
                
                # 파이프라인 요약 로그
                logger.info(f"-" * 40)
                logger.info(f"[STREAM PIPELINE SUMMARY]")
                logger.info(f"  1. 질문 분석:     {pipeline_times['1_query_analysis']:.3f}초 ({pipeline_times['1_query_analysis']/processing_time*100:.1f}%)")
                logger.info(f"  2. DB 조회:       {pipeline_times['2_db_query']:.3f}초 ({pipeline_times['2_db_query']/processing_time*100:.1f}%)")
                logger.info(f"  3. 벡터 검색:     {pipeline_times['3_vector_search']:.3f}초 ({pipeline_times['3_vector_search']/processing_time*100:.1f}%)")
                logger.info(f"  4. TTFT:          {pipeline_times.get('4_ttft', 0):.3f}초")
                logger.info(f"  4. 응답 생성:     {pipeline_times['4_response_generation']:.3f}초 ({pipeline_times['4_response_generation']/processing_time*100:.1f}%)")
                logger.info(f"  5. 기록 저장:     {pipeline_times['5_history_save']:.3f}초 ({pipeline_times['5_history_save']/processing_time*100:.1f}%)")
                logger.info(f"  ──────────────────")
                logger.info(f"  총 처리 시간:     {processing_time:.3f}초")
                logger.info(f"=" * 60)
                
                # 완료 메시지 (파이프라인 시간 포함)
                yield f"data: {json.dumps({'done': True, 'processing_time': processing_time, 'pipeline_times': pipeline_times}, ensure_ascii=False)}\n\n"
                
            except Exception as e:
                logger.error(f"Streaming error: {e}")
                yield f"data: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"

        response = StreamingHttpResponse(
            event_stream(),
            content_type='text/event-stream'
        )
        response['Cache-Control'] = 'no-cache'
        response['X-Accel-Buffering'] = 'no'
        return response


class StatusView(AsyncAPIView):
    """
    GET /api/status
    
    RAG 시스템 상태 조회 API
    """

    async def get(self, request) -> Response:
        """시스템 상태를 반환합니다."""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def get_rag_status():
                rag_chain = get_rag_chain()
                return rag_chain.get_status()

            rag_status = await get_rag_status()

            # 마지막 ingestion 시간 조회
            @sync_to_async
            def get_last_ingestion():
                last_log = IngestionLog.objects.filter(
                    status='completed'
                ).order_by('-completed_at').first()
                return last_log.completed_at if last_log else None

            @sync_to_async
            def get_total_records():
                return DutyRecord.objects.count()

            last_ingestion = await get_last_ingestion()
            total_records = await get_total_records()

            response_data = {
                'status': 'ready' if rag_status['ready'] else 'not_ready',
                'retriever': rag_status['retriever'],
                'llm_model': rag_status['llm_model'],
                'top_k': rag_status['top_k'],
                'ready': rag_status['ready'],
                'last_ingestion': last_ingestion,
                'total_records': total_records,
            }

            return Response(response_data)

        except Exception as e:
            logger.error(f"Status error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class ReloadIndexView(AsyncAPIView):
    """
    POST /api/reload_index
    
    시스템 갱신 API (SQL 기반이므로 즉시 완료)
    """

    async def post(self, request) -> Response:
        """시스템을 갱신합니다."""
        from asgiref.sync import sync_to_async
        from duty_rag.models import DutyRecord

        try:
            @sync_to_async
            def get_record_count():
                return DutyRecord.objects.count()

            record_count = await get_record_count()

            return Response({
                'success': True,
                'message': '시스템이 준비되었습니다. (SQL 기반 - 인덱싱 불필요)',
                'records_processed': record_count,
            })

        except Exception as e:
            logger.error(f"Reload error: {e}")
            return Response(
                {
                    'success': False,
                    'message': f'오류가 발생했습니다: {str(e)}',
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class QueryHistoryView(AsyncAPIView):
    """
    GET /api/history
    
    질의 기록 조회 API
    """

    async def get(self, request) -> Response:
        """최근 질의 기록을 반환합니다."""
        from asgiref.sync import sync_to_async

        try:
            limit = int(request.query_params.get('limit', 20))
            limit = min(limit, 100)  # 최대 100개

            @sync_to_async
            def get_history():
                queryset = QueryLog.objects.order_by('-created_at')[:limit]
                return list(queryset.values(
                    'id', 'query', 'response', 'processing_time', 'created_at'
                ))

            history = await get_history()

            return Response({
                'history': history,
                'count': len(history),
            })

        except Exception as e:
            logger.error(f"History error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DutyListCreateView(AsyncAPIView):
    """
    GET /api/duties - 당직표 목록 조회
    POST /api/duties - 당직 추가
    """

    async def get(self, request) -> Response:
        """당직표 목록을 조회합니다."""
        from asgiref.sync import sync_to_async

        try:
            # 필터 파라미터
            date_from = request.query_params.get('date_from')
            date_to = request.query_params.get('date_to')
            department = request.query_params.get('department')
            employee = request.query_params.get('employee')

            @sync_to_async
            def get_duties():
                queryset = DutyRecord.objects.all().order_by('-date', 'department_name', 'time_slot')
                
                if date_from:
                    queryset = queryset.filter(date__gte=date_from)
                if date_to:
                    queryset = queryset.filter(date__lte=date_to)
                if department:
                    queryset = queryset.filter(department_name__icontains=department)
                if employee:
                    queryset = queryset.filter(employee__icontains=employee)
                
                return list(queryset.values(
                    'id', 'date', 'department_name', 'time_slot', 
                    'employee', 'duty_type', 'phone', 'note', 'created_at'
                ))

            duties = await get_duties()

            return Response({
                'duties': duties,
                'count': len(duties),
            })

        except Exception as e:
            logger.error(f"Duty list error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def post(self, request) -> Response:
        """새 당직을 추가합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        serializer = DutyRecordCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {'error': serializer.errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            @sync_to_async
            def create_duty():
                data = serializer.validated_data
                duty = DutyRecord.objects.create(
                    date=data['date'],
                    department_name=data['department_name'],
                    time_slot=data.get('time_slot', '8A-8A'),
                    employee=data['employee'],
                    duty_type=data.get('duty_type', 'regular'),
                    phone=data.get('phone', ''),
                    note=data.get('note', ''),
                )
                return {
                    'id': duty.id,
                    'date': str(duty.date),
                    'department_name': duty.department_name,
                    'time_slot': duty.time_slot,
                    'employee': duty.employee,
                    'duty_type': duty.duty_type,
                    'phone': duty.phone,
                    'note': duty.note,
                }

            duty_data = await create_duty()

            return Response({
                'success': True,
                'message': '당직이 추가되었습니다.',
                'duty': duty_data,
            }, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Duty create error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DutyDetailView(AsyncAPIView):
    """
    GET /api/duties/<id> - 당직 상세 조회
    PUT /api/duties/<id> - 당직 수정
    DELETE /api/duties/<id> - 당직 삭제
    """

    async def get(self, request, pk: int) -> Response:
        """당직 상세 정보를 조회합니다."""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def get_duty():
                return DutyRecord.objects.filter(pk=pk).values(
                    'id', 'date', 'department_name', 'time_slot',
                    'employee', 'duty_type', 'phone', 'note',
                    'created_at', 'updated_at'
                ).first()

            duty = await get_duty()

            if not duty:
                return Response(
                    {'error': '당직 정보를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({'duty': duty})

        except Exception as e:
            logger.error(f"Duty detail error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def put(self, request, pk: int) -> Response:
        """당직 정보를 수정합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        serializer = DutyRecordCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {'error': serializer.errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            @sync_to_async
            def update_duty():
                data = serializer.validated_data
                updated = DutyRecord.objects.filter(pk=pk).update(
                    date=data['date'],
                    department_name=data['department_name'],
                    time_slot=data.get('time_slot', '8A-8A'),
                    employee=data['employee'],
                    duty_type=data.get('duty_type', 'regular'),
                    phone=data.get('phone', ''),
                    note=data.get('note', ''),
                )
                if updated:
                    duty = DutyRecord.objects.get(pk=pk)
                    return {
                        'id': duty.id,
                        'date': str(duty.date),
                        'department_name': duty.department_name,
                        'time_slot': duty.time_slot,
                        'employee': duty.employee,
                        'duty_type': duty.duty_type,
                        'phone': duty.phone,
                        'note': duty.note,
                    }
                return None

            duty_data = await update_duty()

            if not duty_data:
                return Response(
                    {'error': '당직 정보를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '당직이 수정되었습니다.',
                'duty': duty_data,
            })

        except Exception as e:
            logger.error(f"Duty update error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def delete(self, request, pk: int) -> Response:
        """당직을 삭제합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def delete_duty():
                deleted, _ = DutyRecord.objects.filter(pk=pk).delete()
                return deleted > 0

            deleted = await delete_duty()

            if not deleted:
                return Response(
                    {'error': '당직 정보를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '당직이 삭제되었습니다.',
            })

        except Exception as e:
            logger.error(f"Duty delete error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DutyBulkCreateView(AsyncAPIView):
    """
    POST /api/duties/bulk - 당직 일괄 추가
    """

    @async_admin_required
    async def post(self, request) -> Response:
        """여러 당직을 일괄 추가합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        serializer = DutyBulkCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {'error': serializer.errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            @sync_to_async
            def bulk_create():
                duties_data = serializer.validated_data['duties']
                duties = [DutyRecord(**data) for data in duties_data]
                created = DutyRecord.objects.bulk_create(duties)
                return len(created)

            count = await bulk_create()

            return Response({
                'success': True,
                'message': f'{count}개의 당직이 추가되었습니다.',
                'count': count,
            }, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Duty bulk create error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DutyBulkDeleteView(AsyncAPIView):
    """
    POST /api/duties/bulk_delete - 당직 일괄 삭제
    """

    @async_admin_required
    async def post(self, request) -> Response:
        """여러 당직을 일괄 삭제합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        ids = request.data.get('ids', [])

        if not ids or not isinstance(ids, list):
            return Response(
                {'error': '삭제할 당직 ID 목록을 제공해주세요.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            @sync_to_async
            def bulk_delete():
                deleted, _ = DutyRecord.objects.filter(pk__in=ids).delete()
                return deleted

            count = await bulk_delete()

            return Response({
                'success': True,
                'message': f'{count}개의 당직이 삭제되었습니다.',
                'count': count,
            })

        except Exception as e:
            logger.error(f"Duty bulk delete error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DepartmentListCreateView(AsyncAPIView):
    """
    GET /api/departments - 진료과 목록 조회
    POST /api/departments - 진료과 추가
    """

    async def get(self, request) -> Response:
        """진료과 목록을 조회합니다."""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def get_departments():
                queryset = Department.objects.filter(is_active=True).order_by('name')
                return list(queryset.values('id', 'name', 'phone'))

            departments = await get_departments()

            return Response({
                'departments': departments,
                'count': len(departments),
            })

        except Exception as e:
            logger.error(f"Department list error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def post(self, request) -> Response:
        """진료과를 추가합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        name = request.data.get('name', '').strip()
        phone = request.data.get('phone', '').strip()

        if not name:
            return Response(
                {'error': '진료과명을 입력해주세요.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            @sync_to_async
            def create_department():
                dept, created = Department.objects.get_or_create(
                    name=name,
                    defaults={'phone': phone}
                )
                if not created:
                    return None
                return {
                    'id': dept.id,
                    'name': dept.name,
                    'phone': dept.phone,
                }

            dept_data = await create_department()

            if dept_data is None:
                return Response(
                    {'error': '이미 존재하는 진료과입니다.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            return Response({
                'success': True,
                'message': '진료과가 추가되었습니다.',
                'department': dept_data,
            }, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Department create error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DepartmentDetailView(AsyncAPIView):
    """
    PUT /api/departments/<id> - 진료과 수정
    DELETE /api/departments/<id> - 진료과 삭제
    """

    @async_admin_required
    async def put(self, request, pk: int) -> Response:
        """진료과를 수정합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            name = request.data.get('name')
            phone = request.data.get('phone')
            
            @sync_to_async
            def update_department():
                try:
                    dept = Department.objects.get(pk=pk)
                    if name is not None:
                        dept.name = name
                    if phone is not None:
                        dept.phone = phone
                    dept.save()
                    return {
                        'id': dept.id,
                        'name': dept.name,
                        'phone': dept.phone,
                    }
                except Department.DoesNotExist:
                    return None

            dept_data = await update_department()

            if dept_data is None:
                return Response(
                    {'error': '진료과를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '진료과가 수정되었습니다.',
                'department': dept_data,
            })

        except Exception as e:
            logger.error(f"Department update error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def delete(self, request, pk: int) -> Response:
        """진료과를 삭제합니다 (비활성화). (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def delete_department():
                updated = Department.objects.filter(pk=pk).update(is_active=False)
                return updated > 0

            deleted = await delete_department()

            if not deleted:
                return Response(
                    {'error': '진료과를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '진료과가 삭제되었습니다.',
            })

        except Exception as e:
            logger.error(f"Department delete error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class TimeSlotListCreateView(AsyncAPIView):
    """
    GET /api/timeslots - 시간대 목록 조회
    POST /api/timeslots - 시간대 추가
    """

    async def get(self, request) -> Response:
        """시간대 목록을 조회합니다."""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def get_timeslots():
                queryset = TimeSlot.objects.all().order_by('department', 'start_time')
                result = []
                for ts in queryset:
                    result.append({
                        'id': ts.id,
                        'name': ts.name,
                        'department': ts.department or '',
                        'start_time': ts.start_time.strftime('%H:%M'),
                        'end_time': ts.end_time.strftime('%H:%M'),
                        'is_overnight': ts.is_overnight,
                    })
                return result

            timeslots = await get_timeslots()

            return Response({
                'timeslots': timeslots,
                'count': len(timeslots),
            })

        except Exception as e:
            logger.error(f"TimeSlot list error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def post(self, request) -> Response:
        """시간대를 추가합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async
        from datetime import datetime

        department = request.data.get('department', '').strip()
        start_time = request.data.get('start_time', '').strip()
        end_time = request.data.get('end_time', '').strip()

        if not start_time or not end_time:
            return Response(
                {'error': '시작시간과 종료시간을 선택해주세요.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            start_time_obj = datetime.strptime(start_time, '%H:%M').time()
            end_time_obj = datetime.strptime(end_time, '%H:%M').time()

            @sync_to_async
            def create_timeslot():
                ts = TimeSlot.objects.create(
                    department=department or None,
                    start_time=start_time_obj,
                    end_time=end_time_obj,
                )
                return {
                    'id': ts.id,
                    'name': ts.name,
                    'department': ts.department or '',
                    'start_time': ts.start_time.strftime('%H:%M'),
                    'end_time': ts.end_time.strftime('%H:%M'),
                    'is_overnight': ts.is_overnight,
                }

            ts_data = await create_timeslot()

            return Response({
                'success': True,
                'message': '시간대가 추가되었습니다.',
                'timeslot': ts_data,
            }, status=status.HTTP_201_CREATED)

        except ValueError:
            return Response(
                {'error': '올바른 시간 형식이 아닙니다.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        except Exception as e:
            logger.error(f"TimeSlot create error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class TimeSlotDetailView(AsyncAPIView):
    """
    PUT /api/timeslots/<id> - 시간대 수정
    DELETE /api/timeslots/<id> - 시간대 삭제
    """

    @async_admin_required
    async def put(self, request, pk: int) -> Response:
        """시간대를 수정합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async
        from datetime import datetime

        try:
            department = request.data.get('department', '').strip()
            start_time = request.data.get('start_time', '').strip()
            end_time = request.data.get('end_time', '').strip()

            @sync_to_async
            def update_timeslot():
                try:
                    ts = TimeSlot.objects.get(pk=pk)
                    if 'department' in request.data:
                        ts.department = department or None
                    if start_time:
                        ts.start_time = datetime.strptime(start_time, '%H:%M').time()
                    if end_time:
                        ts.end_time = datetime.strptime(end_time, '%H:%M').time()
                    ts.save()
                    return {
                        'id': ts.id,
                        'name': ts.name,
                        'department': ts.department or '',
                        'start_time': ts.start_time.strftime('%H:%M'),
                        'end_time': ts.end_time.strftime('%H:%M'),
                        'is_overnight': ts.is_overnight,
                    }
                except TimeSlot.DoesNotExist:
                    return None

            ts_data = await update_timeslot()

            if ts_data is None:
                return Response(
                    {'error': '시간대를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '시간대가 수정되었습니다.',
                'timeslot': ts_data,
            })

        except Exception as e:
            logger.error(f"TimeSlot update error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def delete(self, request, pk: int) -> Response:
        """시간대를 삭제합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def delete_timeslot():
                deleted, _ = TimeSlot.objects.filter(pk=pk).delete()
                return deleted > 0

            deleted = await delete_timeslot()

            if not deleted:
                return Response(
                    {'error': '시간대를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '시간대가 삭제되었습니다.',
            })

        except Exception as e:
            logger.error(f"TimeSlot delete error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DoctorListCreateView(AsyncAPIView):
    """
    GET /api/doctors - 당직의사 목록 조회
    POST /api/doctors - 당직의사 추가
    """

    async def get(self, request) -> Response:
        """당직의사 목록을 조회합니다."""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def get_doctors():
                queryset = Doctor.objects.filter(is_active=True).order_by('name')
                return list(queryset.values('id', 'name', 'department', 'phone'))

            doctors = await get_doctors()

            return Response({
                'doctors': doctors,
                'count': len(doctors),
            })

        except Exception as e:
            logger.error(f"Doctor list error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def post(self, request) -> Response:
        """당직의사를 추가합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        serializer = DoctorCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {'error': serializer.errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            @sync_to_async
            def create_doctor():
                data = serializer.validated_data
                doctor = Doctor.objects.create(
                    name=data['name'],
                    department=data.get('department', ''),
                    phone=data.get('phone', ''),
                )
                return {
                    'id': doctor.id,
                    'name': doctor.name,
                    'department': doctor.department,
                    'phone': doctor.phone,
                }

            doctor_data = await create_doctor()

            return Response({
                'success': True,
                'message': '당직의사가 추가되었습니다.',
                'doctor': doctor_data,
            }, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Doctor create error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class DoctorDetailView(AsyncAPIView):
    """
    PUT /api/doctors/<id> - 당직의사 수정
    DELETE /api/doctors/<id> - 당직의사 삭제
    """

    @async_admin_required
    async def put(self, request, pk: int) -> Response:
        """당직의사를 수정합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def update_doctor():
                try:
                    doctor = Doctor.objects.get(pk=pk)
                    if 'name' in request.data:
                        doctor.name = request.data['name']
                    if 'department' in request.data:
                        doctor.department = request.data.get('department', '')
                    if 'phone' in request.data:
                        doctor.phone = request.data.get('phone', '')
                    doctor.save()
                    return {
                        'id': doctor.id,
                        'name': doctor.name,
                        'department': doctor.department,
                        'phone': doctor.phone,
                    }
                except Doctor.DoesNotExist:
                    return None

            doctor_data = await update_doctor()

            if doctor_data is None:
                return Response(
                    {'error': '당직의사를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '당직의사가 수정되었습니다.',
                'doctor': doctor_data,
            })

        except Exception as e:
            logger.error(f"Doctor update error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def delete(self, request, pk: int) -> Response:
        """당직의사를 삭제합니다 (비활성화). (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def delete_doctor():
                updated = Doctor.objects.filter(pk=pk).update(is_active=False)
                return updated > 0

            deleted = await delete_doctor()

            if not deleted:
                return Response(
                    {'error': '당직의사를 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': '당직의사가 삭제되었습니다.',
            })

        except Exception as e:
            logger.error(f"Doctor delete error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class PAMappingListCreateView(AsyncAPIView):
    """
    GET /api/pa-mappings - PA 매핑 목록 조회
    POST /api/pa-mappings - PA 매핑 추가
    """

    async def get(self, request) -> Response:
        """PA 매핑 목록을 조회합니다."""
        from asgiref.sync import sync_to_async

        try:
            department_filter = request.query_params.get('department', None)
            slot_filter = request.query_params.get('slot_name', None)
            professor_filter = request.query_params.get('professor_name', None)
            
            @sync_to_async
            def get_mappings():
                queryset = PAMapping.objects.all().order_by('-date', 'department', 'slot_name', 'professor_name')
                
                if department_filter:
                    queryset = queryset.filter(department__icontains=department_filter)
                if slot_filter:
                    queryset = queryset.filter(slot_name__icontains=slot_filter)
                if professor_filter:
                    queryset = queryset.filter(professor_name__icontains=professor_filter)
                
                return list(queryset.values(
                    'id', 'date', 'department', 'slot_name', 'professor_name', 
                    'staff_name', 'phone', 'created_at', 'updated_at'
                ))

            mappings = await get_mappings()

            return Response({
                'mappings': mappings,
                'count': len(mappings),
            })

        except Exception as e:
            logger.error(f"PAMapping list error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def post(self, request) -> Response:
        """PA 매핑을 추가합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        serializer = PAMappingCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {'error': serializer.errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            @sync_to_async
            def create_mapping():
                data = serializer.validated_data
                date_val = data.get('date')
                # 중복 체크
                existing = PAMapping.objects.filter(
                    date=date_val,
                    department=data.get('department', ''),
                    slot_name=data['slot_name'],
                    professor_name=data['professor_name']
                ).first()
                
                if existing:
                    return {'error': '이미 존재하는 매핑입니다.'}
                
                mapping = PAMapping.objects.create(
                    date=date_val,
                    department=data.get('department', ''),
                    slot_name=data['slot_name'],
                    professor_name=data['professor_name'],
                    staff_name=data['staff_name'],
                    phone=data.get('phone', ''),
                )
                return {
                    'id': mapping.id,
                    'date': str(mapping.date) if mapping.date else None,
                    'department': mapping.department,
                    'slot_name': mapping.slot_name,
                    'professor_name': mapping.professor_name,
                    'staff_name': mapping.staff_name,
                    'phone': mapping.phone,
                }

            result = await create_mapping()

            if 'error' in result:
                return Response(
                    {'error': result['error']},
                    status=status.HTTP_400_BAD_REQUEST
                )

            return Response({
                'success': True,
                'message': 'PA 매핑이 추가되었습니다.',
                'mapping': result,
            }, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"PAMapping create error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class PAMappingDetailView(AsyncAPIView):
    """
    PUT /api/pa-mappings/<id> - PA 매핑 수정
    DELETE /api/pa-mappings/<id> - PA 매핑 삭제
    """

    @async_admin_required
    async def put(self, request, pk: int) -> Response:
        """PA 매핑을 수정합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def update_mapping():
                try:
                    mapping = PAMapping.objects.get(pk=pk)
                    if 'department' in request.data:
                        mapping.department = request.data.get('department', '')
                    if 'slot_name' in request.data:
                        mapping.slot_name = request.data['slot_name']
                    if 'professor_name' in request.data:
                        mapping.professor_name = request.data['professor_name']
                    if 'staff_name' in request.data:
                        mapping.staff_name = request.data['staff_name']
                    if 'phone' in request.data:
                        mapping.phone = request.data.get('phone', '')
                    mapping.save()
                    return {
                        'id': mapping.id,
                        'department': mapping.department,
                        'slot_name': mapping.slot_name,
                        'professor_name': mapping.professor_name,
                        'staff_name': mapping.staff_name,
                        'phone': mapping.phone,
                    }
                except PAMapping.DoesNotExist:
                    return None

            mapping_data = await update_mapping()

            if mapping_data is None:
                return Response(
                    {'error': 'PA 매핑을 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': 'PA 매핑이 수정되었습니다.',
                'mapping': mapping_data,
            })

        except Exception as e:
            logger.error(f"PAMapping update error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @async_admin_required
    async def delete(self, request, pk: int) -> Response:
        """PA 매핑을 삭제합니다. (관리자 권한 필요)"""
        from asgiref.sync import sync_to_async

        try:
            @sync_to_async
            def delete_mapping():
                deleted, _ = PAMapping.objects.filter(pk=pk).delete()
                return deleted > 0

            deleted = await delete_mapping()

            if not deleted:
                return Response(
                    {'error': 'PA 매핑을 찾을 수 없습니다.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            return Response({
                'success': True,
                'message': 'PA 매핑이 삭제되었습니다.',
            })

        except Exception as e:
            logger.error(f"PAMapping delete error: {e}")
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
