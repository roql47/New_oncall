"""
SQL + LLM + 벡터 검색 기반 당직표/전화번호부 조회 시스템
SQL 조회 + FAISS 벡터 검색으로 의미적 질문도 처리
"""
import json
import logging
import os
import re
import ssl
import time
import threading
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional

# Windows SSL 인증서 문제 해결 (모든 라이브러리에 적용)
os.environ['GRPC_SSL_CIPHER_SUITES'] = 'HIGH+ECDSA'
os.environ['SSL_CERT_FILE'] = ''
os.environ['REQUESTS_CA_BUNDLE'] = ''
os.environ['CURL_CA_BUNDLE'] = ''

# SSL 검증 완전 비활성화 (Windows 개발 환경용)
ssl._create_default_https_context = ssl._create_unverified_context

# httpx SSL 검증 비활성화
try:
    import httpx
    # httpx 기본 클라이언트 SSL 검증 비활성화
    _original_client = httpx.Client
    _original_async_client = httpx.AsyncClient
    
    class _NoSSLClient(httpx.Client):
        def __init__(self, *args, **kwargs):
            kwargs['verify'] = False
            super().__init__(*args, **kwargs)
    
    class _NoSSLAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs):
            kwargs['verify'] = False
            super().__init__(*args, **kwargs)
    
    httpx.Client = _NoSSLClient
    httpx.AsyncClient = _NoSSLAsyncClient
except ImportError:
    pass

# Google API 클라이언트 SSL 비활성화
try:
    import google.generativeai as genai
    # transport 설정
    genai.configure(transport='rest')
except Exception:
    pass

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser

logger = logging.getLogger(__name__)

# 싱글톤 인스턴스
_rag_chain_instance = None
_rag_chain_lock = threading.Lock()

# 세션별 대화 기록
_conversation_memory: Dict[str, List[Dict[str, Any]]] = {}
_memory_lock = threading.Lock()
MAX_MEMORY_SIZE = 7


def get_rag_chain():
    """싱글톤 인스턴스 반환"""
    global _rag_chain_instance
    if _rag_chain_instance is None:
        with _rag_chain_lock:
            if _rag_chain_instance is None:
                _rag_chain_instance = DutyRAGChain()
                logger.info("Created new DutyRAGChain instance")
    return _rag_chain_instance


def reload_rag_chain():
    """체인 리로드 (호환성 유지)"""
    global _rag_chain_instance
    with _rag_chain_lock:
        _rag_chain_instance = DutyRAGChain()
        logger.info("Reloaded DutyRAGChain instance")


class DutyRAGChain:
    """
    SQL + LLM 기반 당직표 조회 시스템
    
    흐름:
    1. LLM이 사용자 질문 분석 → 날짜, 진료과 추출
    2. SQL로 DB 직접 조회
    3. LLM이 결과를 자연어로 응답
    """

    # 쿼리 분석 프롬프트
    QUERY_ANALYSIS_PROMPT = """당신은 병원 당직표 및 전화번호부 조회 시스템입니다.
사용자의 질문을 분석하여 다음 정보를 JSON으로 추출하세요.

현재 시간: {current_time}
오늘 날짜: {today}
오늘 요일: {weekday}

추출할 정보:
- date: 조회할 날짜 (YYYY-MM-DD 형식, 없으면 null)
- date_from: 기간 조회 시작일 (YYYY-MM-DD, 없으면 null)
- date_to: 기간 조회 종료일 (YYYY-MM-DD, 없으면 null)
- department: 진료과명 (없으면 null)
- employee: 당직자/PA 이름 (없으면 null)
- professor: 교수 이름 (없으면 null) - "김OO 교수님 담당 PA" 같은 질문에서 추출
- slot_name: 슬롯명 (DAY PA, EVENING PA 등, 없으면 null)
- section: 부서/센터명 (전화번호 조회용, 없으면 null)
- role: 역할/직위명 (전화번호 조회용, 없으면 null)
- search_term: 전화번호 검색어 (전화번호 조회용, 없으면 null)
- query_type: 질문 유형 (아래 중 하나 선택)
  * "duty" - 당직 정보 조회 (기본값)
  * "professor_pa" - 특정 교수님 담당 PA 조회 (DAY PA, EVENING PA 등)
  * "pa_professors" - 특정 PA의 담당 교수 목록 조회
  * "phonebook" - 원내 전화번호 조회

날짜 해석 규칙:
- "오늘", "지금" → {today}
- "내일" → 오늘 + 1일
- "모레" → 오늘 + 2일
- "다음주 월요일" → 다음 주의 월요일
- "이번주 금요일" → 이번 주의 금요일
- "12월 15일" → 2025-12-15

질문 유형 예시:
- "오늘 당직 누구야?" → query_type: "duty"
- "조준환 교수님 담당 DAY PA 누구야?" → query_type: "professor_pa", professor: "조준환", slot_name: "DAY PA"
- "김철수 교수님 EVENING PA는?" → query_type: "professor_pa", professor: "김철수", slot_name: "EVENING PA"
- "홍길동 담당 교수는?" → query_type: "pa_professors", employee: "홍길동"
- "순환기내과 DAY PA 중 조준환 교수 담당은?" → query_type: "professor_pa", department: "순환기내과", professor: "조준환", slot_name: "DAY PA"
- "암병원병원장 전화번호 알려줘" → query_type: "phonebook", role: "암병원병원장"
- "부정맥센터 스테이션 번호" → query_type: "phonebook", section: "부정맥센터", role: "스테이션"
- "응급실 전화번호" → query_type: "phonebook", search_term: "응급실"
- "112병동 연락처" → query_type: "phonebook", section: "112병동"
- "의국 전화" → query_type: "phonebook", role: "의국"

[중요] 후속 질문 해석 규칙:
- 이전 대화가 당직(duty) 관련이면, 후속 질문도 당직 관련으로 해석하세요.
- "그 중에서", "~만", "~것만" 등의 표현은 이전 답변을 필터링하는 요청입니다.
- 예: 이전에 "조진환교수 당직"을 물었고 → "순환기내과병동만 알려줘" → 조진환교수의 순환기내과병동 당직만 조회
  → query_type: "duty", professor: "조진환", department: "순환기내과병동"
- 이전 대화의 professor, employee, department 정보를 유지하면서 새 조건을 추가하세요.

이전 대화:
{history}

사용자 질문: {question}

JSON만 출력하세요:"""

    # 응답 생성 프롬프트
    RESPONSE_PROMPT = """당신은 친절한 병원 당직표 및 전화번호 안내 도우미입니다.

현재 시간: {current_time}
오늘 날짜: {today}

조회된 정보:
{duty_data}

사용자 질문: {question}

위 정보를 바탕으로 친절하고 명확하게 답변하세요.

중요 규칙:
1. 당직자가 "DAY PA", "EVENING PA" 등의 슬롯명인 경우, 반드시 그 아래에 있는 교수별 담당자 정보를 안내하세요.
2. "→ 교수명 담당: 담당자명" 형식의 정보가 있으면 실제 담당자 이름을 함께 안내하세요.
3. 연락처/전화번호가 있으면 함께 안내하세요.
4. 전화번호 조회 시 위치 정보가 있으면 함께 안내하세요.
5. 정보가 없으면 "해당 조건의 정보를 찾을 수 없습니다"라고 답하세요.
6. 여러 개의 전화번호가 있으면 모두 안내하세요.

답변 예시:
- "오후 2시 당직은 DAY PA입니다. 교수별 담당자: 조진환 교수 - 김보경, 김상욱 교수 - 김보경 (연락처: 010-9503-9658)"
- "조준환 교수님 담당 DAY PA는 홍길동입니다. 연락처: 010-1234-5678"
- "부정맥센터 스테이션 전화번호는 1250, 1251입니다. (위치: 1F)"
- "암병원병원장 전화번호는 6743입니다."""""

    def __init__(self):
        """초기화"""
        from django.conf import settings
        import google.generativeai as genai
        
        self.api_key = settings.GOOGLE_API_KEY
        self.model_name = settings.RAG_CONFIG.get('LLM_MODEL', 'gemini-2.5-flash')
        
        # Google API 설정 (REST 사용으로 gRPC SSL 문제 우회)
        genai.configure(api_key=self.api_key, transport='rest')
        
        # LLM 초기화
        self.llm = ChatGoogleGenerativeAI(
            model=self.model_name,
            google_api_key=self.api_key,
            temperature=0.1,
            convert_system_message_to_human=True,
        )
        
        # 스트리밍 LLM 미리 초기화 (TTFT 개선)
        self.streaming_llm = ChatGoogleGenerativeAI(
            model=self.model_name,
            google_api_key=self.api_key,
            temperature=0.1,
            streaming=True,
            convert_system_message_to_human=True,
        )
        
        self.output_parser = StrOutputParser()
        
        # 프롬프트 템플릿
        self.analysis_prompt = ChatPromptTemplate.from_template(self.QUERY_ANALYSIS_PROMPT)
        self.response_prompt = ChatPromptTemplate.from_template(self.RESPONSE_PROMPT)

    def _get_today_info(self) -> Dict[str, str]:
        """오늘 날짜/시간 정보 (클라이언트 시간 우선)"""
        # 클라이언트 시간이 있으면 사용
        client_date = getattr(self, '_client_date', '')
        client_time = getattr(self, '_client_time', '')
        
        if client_date:
            try:
                today = datetime.strptime(client_date, '%Y-%m-%d')
            except ValueError:
                today = datetime.now()
        else:
            today = datetime.now()
        
        weekdays = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일']
        
        return {
            'today': today.strftime('%Y-%m-%d'),
            'weekday': weekdays[today.weekday()],
            'current_time': client_time or today.strftime('%Y-%m-%d %H:%M'),
        }

    def _get_conversation_history(self, session_id: str) -> str:
        """대화 기록을 문자열로 반환"""
        with _memory_lock:
            history = _conversation_memory.get(session_id, [])
            if not history:
                return "없음"
            
            parts = []
            for h in history[-3:]:  # 최근 3개만
                # 답변에서 핵심 정보만 추출 (200자)
                answer_summary = h['answer'][:200] + "..." if len(h['answer']) > 200 else h['answer']
                parts.append(f"사용자: {h['question']}\n시스템 응답 요약: {answer_summary}")
            return "\n---\n".join(parts)

    def _add_to_history(self, session_id: str, question: str, answer: str):
        """대화 기록 추가"""
        with _memory_lock:
            if session_id not in _conversation_memory:
                _conversation_memory[session_id] = []
            
            _conversation_memory[session_id].append({
                'question': question,
                'answer': answer,
            })
            
            if len(_conversation_memory[session_id]) > MAX_MEMORY_SIZE:
                _conversation_memory[session_id] = _conversation_memory[session_id][-MAX_MEMORY_SIZE:]

    def _analyze_query(self, question: str, session_id: str) -> Dict[str, Any]:
        """LLM으로 질문 분석"""
        today_info = self._get_today_info()
        history = self._get_conversation_history(session_id)
        
        try:
            chain = self.analysis_prompt | self.llm | self.output_parser
            result = chain.invoke({
                'today': today_info['today'],
                'weekday': today_info['weekday'],
                'current_time': today_info['current_time'],
                'history': history,
                'question': question,
            })
            
            # JSON 파싱
            result = result.strip()
            if result.startswith('```'):
                result = result.split('```')[1]
                if result.startswith('json'):
                    result = result[4:]
            
            parsed = json.loads(result)
            logger.info(f"Query analysis result: {parsed}")
            return parsed
            
        except Exception as e:
            logger.error(f"Query analysis error: {e}")
            # 기본값: 오늘 날짜
            return {'date': today_info['today']}

    def _query_database(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        """DB에서 당직 데이터 조회 (동기)"""
        from duty_rag.models import DutyRecord, PAMapping
        from django.db.models import Q
        from django.conf import settings
        
        query_type = params.get('query_type', 'duty')
        
        # 전화번호부 조회
        if query_type == 'phonebook':
            return self._query_phonebook(params)
        
        # 교수 담당 PA 조회 (PAMapping 테이블 사용)
        if query_type == 'professor_pa':
            return self._query_professor_pa(params)
        
        # PA의 담당 교수 조회 (PAMapping 테이블 사용)
        if query_type == 'pa_professors':
            return self._query_pa_professors(params)
        
        # 일반 당직 정보 조회
        queryset = DutyRecord.objects.all()
        
        # 날짜 조건이 없는지 확인
        has_date_filter = params.get('date') or params.get('date_from') or params.get('date_to')
        
        # 날짜 필터
        if params.get('date'):
            queryset = queryset.filter(date=params['date'])
        elif params.get('date_from') and params.get('date_to'):
            queryset = queryset.filter(date__gte=params['date_from'], date__lte=params['date_to'])
        elif params.get('date_from'):
            queryset = queryset.filter(date__gte=params['date_from'])
        elif params.get('date_to'):
            queryset = queryset.filter(date__lte=params['date_to'])
        
        # 진료과 필터
        if params.get('department'):
            queryset = queryset.filter(department_name__icontains=params['department'])
        
        # 당직자 필터 (employee 또는 professor로 당직자 검색)
        search_name = params.get('employee') or params.get('professor')
        if search_name:
            queryset = queryset.filter(employee__icontains=search_name)
            # "언제"라는 질문 - 날짜 조건이 없으면 오늘 이후만 조회
            if not has_date_filter:
                from datetime import date
                queryset = queryset.filter(date__gte=date.today())
        
        # 슬롯명 필터 (time_slot에서 검색)
        if params.get('slot_name'):
            queryset = queryset.filter(time_slot__icontains=params['slot_name'])
        
        # 정렬
        queryset = queryset.order_by('date', 'time_slot')
        
        # 결과 변환 (즉시 평가)
        results = []
        top_k = settings.RAG_CONFIG.get('TOP_K', 10)
        for r in list(queryset[:top_k]):  # 최대 TOP_K개, 즉시 평가
            result = {
                'date': str(r.date),
                'department': r.department_name,
                'time_slot': r.time_slot,
                'employee': r.employee,
                'duty_type': r.duty_type,
                'phone': r.phone or '',
                'note': r.note or '',
            }
            
            # PA 매핑 정보 추가
            # 당직표의 employee(예: "DAY PA")가 PA 매핑의 slot_name인 경우
            if r.employee:
                from django.db.models import Q
                
                # 해당 날짜 또는 상시 적용되는 매핑 조회
                pa_mappings = list(PAMapping.objects.filter(
                    Q(date=r.date) | Q(date__isnull=True),
                    slot_name=r.employee,  # DAY PA = DAY PA
                    department=r.department_name  # 같은 진료과
                ))
                
                # 진료과 무관하게 검색 (공통 매핑)
                if not pa_mappings:
                    pa_mappings = list(PAMapping.objects.filter(
                        Q(date=r.date) | Q(date__isnull=True),
                        slot_name=r.employee,
                        department=''
                    ))
                
                if pa_mappings:
                    # 여러 교수-담당자 정보를 포함
                    result['pa_mappings'] = [
                        {
                            'professor': m.professor_name, 
                            'staff': m.staff_name, 
                            'phone': m.phone or ''
                        }
                        for m in pa_mappings
                    ]
            
            results.append(result)
        
        logger.info(f"DB query returned {len(results)} results")
        return results
    
    def _query_professor_pa(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        """특정 교수님 담당 PA 조회 (PAMapping 테이블 사용)"""
        from duty_rag.models import PAMapping
        
        professor_name = params.get('professor', '')
        slot_name = params.get('slot_name', '')
        department = params.get('department', '')
        
        queryset = PAMapping.objects.all()
        
        if professor_name:
            queryset = queryset.filter(professor_name__icontains=professor_name)
        
        if slot_name:
            queryset = queryset.filter(slot_name__icontains=slot_name)
        
        if department:
            queryset = queryset.filter(department__icontains=department)
        
        results = []
        for mapping in queryset:
            results.append({
                'type': 'professor_pa',
                'slot_name': mapping.slot_name,
                'professor': mapping.professor_name,
                'department': mapping.department or '',
                'pa_name': mapping.staff_name,
                'pa_phone': mapping.phone or '',
            })
        
        logger.info(f"Professor PA query returned {len(results)} results")
        return results
    
    def _query_pa_professors(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        """특정 PA의 담당 교수 목록 조회 (PAMapping 테이블 사용)"""
        from duty_rag.models import PAMapping
        
        employee_name = params.get('employee', '')
        slot_name = params.get('slot_name', '')
        
        queryset = PAMapping.objects.all()
        
        if employee_name:
            queryset = queryset.filter(staff_name__icontains=employee_name)
        
        if slot_name:
            queryset = queryset.filter(slot_name__icontains=slot_name)
        
        results = []
        for mapping in queryset:
            results.append({
                'type': 'pa_professors',
                'slot_name': mapping.slot_name,
                'pa_name': mapping.staff_name,
                'pa_phone': mapping.phone or '',
                'professor': mapping.professor_name,
                'department': mapping.department or '',
            })
        
        logger.info(f"PA professors query returned {len(results)} results")
        return results

    def _query_phonebook(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        """전화번호부 조회"""
        from duty_rag.models import PhonebookRecord
        from django.db.models import Q
        
        section = params.get('section', '')
        role = params.get('role', '')
        search_term = params.get('search_term', '')
        
        queryset = PhonebookRecord.objects.all()
        
        # 검색어가 있으면 여러 필드에서 검색
        if search_term:
            # 검색어를 토큰으로 분리 (숫자와 문자 분리, 공백 분리)
            # 예: "접수2" -> ["접수", "2"], "통합접수 2" -> ["통합접수", "2"]
            tokens = re.split(r'[\s]+|(?<=\D)(?=\d)|(?<=\d)(?=\D)', search_term)
            tokens = [t.strip() for t in tokens if t.strip()]
            
            if tokens:
                # 모든 토큰이 포함된 결과 찾기
                for token in tokens:
                    queryset = queryset.filter(
                        Q(section__icontains=token) |
                        Q(division__icontains=token) |
                        Q(role__icontains=token) |
                        Q(team__icontains=token) |
                        Q(ext__icontains=token)
                    )
            else:
                # 토큰 분리 실패 시 원본 검색어로 검색
                queryset = queryset.filter(
                    Q(section__icontains=search_term) |
                    Q(division__icontains=search_term) |
                    Q(role__icontains=search_term) |
                    Q(team__icontains=search_term) |
                    Q(ext__icontains=search_term)
                )
        else:
            # 부서/센터 필터
            if section:
                queryset = queryset.filter(
                    Q(section__icontains=section) |
                    Q(division__icontains=section)
                )
            
            # 역할/직위 필터
            if role:
                queryset = queryset.filter(role__icontains=role)
        
        # 정렬
        queryset = queryset.order_by('section', 'role')
        
        results = []
        for record in list(queryset[:30]):  # 최대 30개
            results.append({
                'type': 'phonebook',
                'section': record.section or '',
                'division': record.division or '',
                'role': record.role,
                'ext': record.ext,
                'location': record.location or '',
                'full_phone': record.full_phone or '',
                'block': record.block or '',
            })
        
        logger.info(f"Phonebook query returned {len(results)} results")
        return results

    def _search_phonebook_vector(self, question: str, top_k: int = 5) -> List[Dict[str, Any]]:
        """전화번호부 벡터 검색 (의미적 유사도)"""
        try:
            from duty_rag.rag.phonebook_vectorstore import get_phonebook_vectorstore
            
            vectorstore = get_phonebook_vectorstore()
            
            if not vectorstore.is_ready:
                logger.warning("Phonebook vector store not ready")
                return []
            
            # 벡터 검색 수행
            search_results = vectorstore.search(question, top_k=top_k)
            
            results = []
            for item in search_results:
                metadata = item.get('metadata', {})
                
                # 섹션에서 위치 정보 추출 (예: "부정맥센터 [1F]" -> section="부정맥센터", location="1F")
                section_raw = metadata.get('section', '')
                location = ''
                section = section_raw
                
                # [위치] 패턴 추출
                import re
                match = re.match(r'^(.+?)\s*\[([^\]]+)\]$', section_raw)
                if match:
                    section = match.group(1).strip()
                    location = match.group(2).strip()
                
                phones = metadata.get('phones', [])
                ext = phones[0] if phones else ''
                
                results.append({
                    'type': 'phonebook_vector',
                    'text': item.get('text', ''),
                    'section': section,
                    'role': metadata.get('department', ''),
                    'ext': ext,
                    'location': location,
                    'score': item.get('score', 0),
                })
            
            logger.info(f"Phonebook vector search returned {len(results)} results")
            return results
            
        except Exception as e:
            logger.error(f"Phonebook vector search error: {e}")
            return []

    def _format_duty_data(self, duties: List[Dict[str, Any]]) -> str:
        """당직 데이터를 문자열로 포맷"""
        if not duties:
            return "조회된 정보가 없습니다."
        
        lines = []
        for d in duties:
            # 전화번호부 조회 결과 (SQL 또는 벡터 검색)
            if d.get('type') in ('phonebook', 'phonebook_vector'):
                # 벡터 검색 결과는 text 필드 사용
                if d.get('type') == 'phonebook_vector' and d.get('text'):
                    line = f"- {d['text']}"
                    if d.get('location'):
                        line += f" (위치: {d['location']})"
                    if d.get('score'):
                        line += f" [유사도: {d['score']:.2f}]"
                    lines.append(line)
                    continue
                
                # SQL 결과: 부서/기관 정보 구성
                prefix_parts = []
                if d.get('division'):
                    prefix_parts.append(d['division'])
                if d.get('section'):
                    prefix_parts.append(d['section'])
                
                prefix = " ".join(prefix_parts)
                
                line = f"- {prefix} {d['role']}" if prefix else f"- {d['role']}"
                line += f" 전화번호: {d['ext']}"
                
                if d.get('location'):
                    line += f" (위치: {d['location']})"
                if d.get('full_phone'):
                    line += f" (외부전화: {d['full_phone']})"
                
                lines.append(line)
                continue
            
            # 교수-PA 관계 조회 결과
            if d.get('type') == 'professor_pa':
                line = f"- [{d.get('slot_name', '')}] {d['professor']} 교수님 담당 PA: {d['pa_name']}"
                if d.get('department'):
                    line += f" ({d['department']})"
                if d.get('pa_phone'):
                    line += f" (연락처: {d['pa_phone']})"
                lines.append(line)
                continue
            
            # PA의 담당 교수 조회 결과
            if d.get('type') == 'pa_professors':
                line = f"- [{d.get('slot_name', '')}] {d['pa_name']} → 담당 교수: {d['professor']}"
                if d.get('department'):
                    line += f" ({d['department']})"
                lines.append(line)
                continue
            
            # 일반 당직 정보
            line = f"- {d['date']} {d['department']} {d['time_slot']}: {d['employee']}"
            
            if d.get('phone'):
                line += f" 연락처: {d['phone']}"
            
            # PA 매핑 정보가 있으면 추가
            if d.get('pa_mappings'):
                lines.append(line)
                for pm in d['pa_mappings']:
                    pm_line = f"  → {pm['professor']} 교수 담당: {pm['staff']}"
                    if pm.get('phone'):
                        pm_line += f" (연락처: {pm['phone']})"
                    lines.append(pm_line)
            else:
                lines.append(line)
        
        return "\n".join(lines)

    def _generate_response(self, question: str, duties: List[Dict[str, Any]]) -> str:
        """LLM으로 응답 생성"""
        today_info = self._get_today_info()
        duty_data = self._format_duty_data(duties)
        
        try:
            chain = self.response_prompt | self.llm | self.output_parser
            response = chain.invoke({
                'today': today_info['today'],
                'current_time': today_info['current_time'],
                'duty_data': duty_data,
                'question': question,
            })
            return response
            
        except Exception as e:
            logger.error(f"Response generation error: {e}")
            return f"응답 생성 중 오류가 발생했습니다: {str(e)}"

    def stream_response(self, question: str, duties: List[Dict[str, Any]]):
        """동기 스트리밍 응답 생성 (Generator)"""
        today_info = self._get_today_info()
        duty_data = self._format_duty_data(duties)
        
        try:
            # 미리 초기화된 스트리밍 LLM 사용 (TTFT 개선)
            chain = self.response_prompt | self.streaming_llm
            
            for chunk in chain.stream({
                'today': today_info['today'],
                'current_time': today_info['current_time'],
                'duty_data': duty_data,
                'question': question,
            }):
                if hasattr(chunk, 'content') and chunk.content:
                    content = chunk.content
                    
                    # content가 리스트인 경우 (Gemini 응답 형식)
                    if isinstance(content, list):
                        for item in content:
                            if isinstance(item, dict) and 'text' in item:
                                yield item['text']
                            elif isinstance(item, str):
                                yield item
                    # content가 딕셔너리인 경우
                    elif isinstance(content, dict):
                        if 'text' in content:
                            yield content['text']
                        else:
                            yield str(content)
                    # content가 문자열인 경우
                    else:
                        yield str(content)
                    
        except Exception as e:
            logger.error(f"Streaming response error: {e}")
            yield f"응답 생성 중 오류가 발생했습니다: {str(e)}"

    def query(
        self, 
        question: str, 
        session_id: str = "default",
        current_time: str = "",
        current_date: str = ""
    ) -> Dict[str, Any]:
        """
        질문에 답변합니다.
        
        Args:
            question: 사용자 질문
            session_id: 세션 ID
            current_time: 클라이언트 현재 시간
            current_date: 클라이언트 현재 날짜
            
        Returns:
            Dict: 응답 정보
        """
        start_time = time.time()
        pipeline_times = {}
        
        logger.info(f"=" * 60)
        logger.info(f"[PIPELINE START] 쿼리: {question[:50]}...")
        
        # 클라이언트 시간 정보 저장 (있으면 사용)
        self._client_time = current_time
        self._client_date = current_date
        
        try:
            # 1. 질문 분석
            step_start = time.time()
            params = self._analyze_query(question, session_id)
            pipeline_times['1_query_analysis'] = time.time() - step_start
            logger.info(f"[STEP 1] 질문 분석: {pipeline_times['1_query_analysis']:.3f}초")
            
            # 2. DB 조회
            step_start = time.time()
            duties = self._query_database(params)
            pipeline_times['2_db_query'] = time.time() - step_start
            logger.info(f"[STEP 2] DB 조회: {pipeline_times['2_db_query']:.3f}초 (결과: {len(duties)}건)")
            
            # 3. 벡터 검색 병행 (전화번호부 관련 질문이거나 결과가 없을 때)
            step_start = time.time()
            query_type = params.get('query_type', 'duty')
            is_location_q = self._is_location_question(question)
            
            should_vector_search = (
                query_type == 'phonebook' or  # 전화번호 질문
                (query_type == 'duty' and len(duties) == 0) or  # 당직 결과 없음
                is_location_q  # 위치/장소 질문
            )
            
            logger.info(f"Vector search check: query_type={query_type}, duties={len(duties)}, is_location={is_location_q}, should_search={should_vector_search}")
            
            if should_vector_search:
                vector_results = self._search_phonebook_vector(question, top_k=5)
                logger.info(f"Vector search returned {len(vector_results)} results")
                
                # SQL 결과가 없거나 벡터 검색이 더 관련성 높을 때 사용
                if vector_results:
                    if len(duties) == 0 or is_location_q:
                        # SQL 결과가 없거나 위치 질문이면 벡터 검색 결과 사용
                        # RRF 점수는 0.01~0.02 수준이므로 임계값 제거
                        if len(duties) == 0:
                            duties = vector_results
                        else:
                            # 위치 질문이면 벡터 결과를 앞에 배치
                            duties = vector_results + duties
                        logger.info(f"Using vector search results: {len(vector_results)}")
                    elif query_type != 'phonebook':
                        # 당직 조회인데 결과가 관련 없어 보이면 벡터 결과 추가
                        duties.extend(vector_results)
                        logger.info(f"Added {len(vector_results)} vector results")
            
            pipeline_times['3_vector_search'] = time.time() - step_start
            logger.info(f"[STEP 3] 벡터 검색: {pipeline_times['3_vector_search']:.3f}초 (수행: {should_vector_search})")
            
            # 4. 응답 생성
            step_start = time.time()
            answer = self._generate_response(question, duties)
            pipeline_times['4_response_generation'] = time.time() - step_start
            logger.info(f"[STEP 4] 응답 생성 (LLM): {pipeline_times['4_response_generation']:.3f}초")
            
            # 5. 대화 기록 저장
            step_start = time.time()
            self._add_to_history(session_id, question, answer)
            pipeline_times['5_history_save'] = time.time() - step_start
            logger.info(f"[STEP 5] 대화 기록 저장: {pipeline_times['5_history_save']:.3f}초")
            
            processing_time = time.time() - start_time
            pipeline_times['total'] = processing_time
            
            # 파이프라인 요약 로그
            logger.info(f"-" * 40)
            logger.info(f"[PIPELINE SUMMARY]")
            logger.info(f"  1. 질문 분석:     {pipeline_times['1_query_analysis']:.3f}초 ({pipeline_times['1_query_analysis']/processing_time*100:.1f}%)")
            logger.info(f"  2. DB 조회:       {pipeline_times['2_db_query']:.3f}초 ({pipeline_times['2_db_query']/processing_time*100:.1f}%)")
            logger.info(f"  3. 벡터 검색:     {pipeline_times['3_vector_search']:.3f}초 ({pipeline_times['3_vector_search']/processing_time*100:.1f}%)")
            logger.info(f"  4. 응답 생성:     {pipeline_times['4_response_generation']:.3f}초 ({pipeline_times['4_response_generation']/processing_time*100:.1f}%)")
            logger.info(f"  5. 기록 저장:     {pipeline_times['5_history_save']:.3f}초 ({pipeline_times['5_history_save']/processing_time*100:.1f}%)")
            logger.info(f"  ──────────────────")
            logger.info(f"  총 처리 시간:     {processing_time:.3f}초")
            logger.info(f"=" * 60)
            
            # 소스 정보 (호환성 유지)
            sources = []
            for d in duties:
                if d.get('type') in ('phonebook', 'phonebook_vector'):
                    prefix = d.get('section', '') or d.get('division', '')
                    sources.append({
                        'text': d.get('text', '') or f"{prefix} {d.get('role', '')} 전화번호: {d.get('ext', '')}",
                        'metadata': d,
                        'score': d.get('score', 1.0),
                        'faiss_score': d.get('score', 1.0),
                        'bm25_score': 1.0,
                    })
                elif d.get('type') in ('professor_pa', 'pa_professors'):
                    sources.append({
                        'text': f"{d.get('slot_name', '')} {d.get('professor', '')} → {d.get('pa_name', '')}",
                        'metadata': d,
                        'score': 1.0,
                        'faiss_score': 1.0,
                        'bm25_score': 1.0,
                    })
                else:
                    sources.append({
                        'text': f"{d.get('date', '')} {d.get('department', '')} {d.get('time_slot', '')} {d.get('employee', '')}",
                        'metadata': d,
                        'score': 1.0,
                        'faiss_score': 1.0,
                        'bm25_score': 1.0,
                    })
            
            return {
                'success': True,
                'answer': answer,
                'sources': sources,
                'processing_time': processing_time,
            }
            
        except Exception as e:
            logger.error(f"Query error: {e}")
            processing_time = time.time() - start_time
            return {
                'success': False,
                'answer': f"오류가 발생했습니다: {str(e)}",
                'sources': [],
                'processing_time': processing_time,
            }

    def _is_location_question(self, question: str) -> bool:
        """위치/장소 관련 질문인지 확인"""
        location_keywords = [
            '어디', '위치', '장소', '어디서', '어디야', '어디에',
            '몇층', '몇 층', '찾아', '가려면', '어떻게 가',
        ]
        return any(kw in question for kw in location_keywords)

    def is_ready(self) -> bool:
        """시스템 준비 상태 (항상 True - DB 기반)"""
        return True

    def get_status(self) -> Dict[str, Any]:
        """시스템 상태"""
        from duty_rag.models import DutyRecord, PhonebookRecord
        
        # 벡터 스토어 상태 확인
        vector_status = {'is_ready': False, 'total_documents': 0}
        try:
            from duty_rag.rag.phonebook_vectorstore import get_phonebook_vectorstore
            vectorstore = get_phonebook_vectorstore()
            vector_status = vectorstore.get_status()
        except Exception:
            pass
        
        return {
            'retriever': {
                'type': 'SQL + Vector',
                'status': 'ready',
            },
            'llm_model': self.model_name,
            'top_k': 20,
            'ready': True,
            'total_records': DutyRecord.objects.count(),
            'phonebook_records': PhonebookRecord.objects.count(),
            'vector_store': vector_status,
        }
