"""
Serializers for Hospital Duty RAG System API.
"""
from rest_framework import serializers
from duty_rag.models import QueryLog, DutyRecord, Department, Doctor, PAMapping


class QueryRequestSerializer(serializers.Serializer):
    """질의 요청 시리얼라이저"""
    query = serializers.CharField(
        max_length=1000,
        help_text="사용자 질문"
    )
    session_id = serializers.CharField(
        max_length=100,
        required=False,
        default='default',
        help_text="세션 ID (대화 연속성 유지용)"
    )
    current_time = serializers.CharField(
        max_length=100,
        required=False,
        default='',
        help_text="클라이언트 현재 시간"
    )
    current_date = serializers.CharField(
        max_length=20,
        required=False,
        default='',
        help_text="클라이언트 현재 날짜 (YYYY-MM-DD)"
    )


class SourceSerializer(serializers.Serializer):
    """검색 소스 시리얼라이저"""
    text = serializers.CharField()
    metadata = serializers.DictField()
    score = serializers.FloatField()
    faiss_score = serializers.FloatField(required=False)
    bm25_score = serializers.FloatField(required=False)


class QueryResponseSerializer(serializers.Serializer):
    """질의 응답 시리얼라이저"""
    success = serializers.BooleanField()
    answer = serializers.CharField()
    sources = SourceSerializer(many=True)
    processing_time = serializers.FloatField()


class StatusResponseSerializer(serializers.Serializer):
    """상태 응답 시리얼라이저"""
    status = serializers.CharField()
    retriever = serializers.DictField()
    llm_model = serializers.CharField()
    top_k = serializers.IntegerField()
    ready = serializers.BooleanField()
    last_ingestion = serializers.DateTimeField(allow_null=True)
    total_records = serializers.IntegerField()


class ReloadResponseSerializer(serializers.Serializer):
    """인덱스 리로드 응답 시리얼라이저"""
    success = serializers.BooleanField()
    message = serializers.CharField()
    records_processed = serializers.IntegerField(required=False)


class QueryHistorySerializer(serializers.ModelSerializer):
    """질의 기록 시리얼라이저"""
    class Meta:
        model = QueryLog
        fields = ['id', 'query', 'response', 'processing_time', 'created_at']
        read_only_fields = fields


class DepartmentSerializer(serializers.ModelSerializer):
    """진료과 시리얼라이저"""
    class Meta:
        model = Department
        fields = ['id', 'name', 'phone']


class DutyRecordSerializer(serializers.ModelSerializer):
    """당직 레코드 시리얼라이저"""
    class Meta:
        model = DutyRecord
        fields = [
            'id', 'date', 'department_name', 'time_slot', 
            'employee', 'duty_type', 'phone', 'note',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class DutyRecordCreateSerializer(serializers.Serializer):
    """당직 레코드 생성 시리얼라이저"""
    date = serializers.DateField()
    department_name = serializers.CharField(max_length=100)
    time_slot = serializers.CharField(max_length=50, default='8A-8A')
    employee = serializers.CharField(max_length=100)
    duty_type = serializers.ChoiceField(
        choices=['regular', 'pa', 'oncall', 'backup'],
        default='regular'
    )
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    note = serializers.CharField(required=False, allow_blank=True)


class DutyBulkCreateSerializer(serializers.Serializer):
    """당직 레코드 일괄 생성 시리얼라이저"""
    duties = DutyRecordCreateSerializer(many=True)


class DoctorSerializer(serializers.ModelSerializer):
    """당직의사 시리얼라이저"""
    class Meta:
        model = Doctor
        fields = ['id', 'name', 'department', 'phone', 'is_active']
        read_only_fields = ['id', 'is_active']


class DoctorCreateSerializer(serializers.Serializer):
    """당직의사 생성/수정 시리얼라이저"""
    name = serializers.CharField(max_length=100)
    department = serializers.CharField(max_length=100, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)


class PAMappingSerializer(serializers.ModelSerializer):
    """PA 매핑 시리얼라이저"""
    class Meta:
        model = PAMapping
        fields = ['id', 'date', 'department', 'slot_name', 'professor_name', 'staff_name', 'phone', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class PAMappingCreateSerializer(serializers.Serializer):
    """PA 매핑 생성/수정 시리얼라이저"""
    date = serializers.DateField(required=False, allow_null=True)
    department = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')
    slot_name = serializers.CharField(max_length=100)
    professor_name = serializers.CharField(max_length=100)
    staff_name = serializers.CharField(max_length=100)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
