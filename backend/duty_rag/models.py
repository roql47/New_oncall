"""
Models for Hospital Duty RAG System.
"""
from django.db import models


class Department(models.Model):
    """진료과 모델"""
    name = models.CharField(max_length=100, unique=True, verbose_name='진료과명')
    phone = models.CharField(max_length=20, blank=True, null=True, verbose_name='연락처')
    is_active = models.BooleanField(default=True, verbose_name='활성화')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = '진료과'
        verbose_name_plural = '진료과'
        ordering = ['name']

    def __str__(self):
        return self.name


class Doctor(models.Model):
    """당직의사 모델"""
    name = models.CharField(max_length=100, verbose_name='이름')
    department = models.CharField(max_length=100, blank=True, null=True, verbose_name='소속 진료과')
    phone = models.CharField(max_length=20, blank=True, null=True, verbose_name='연락처')
    is_active = models.BooleanField(default=True, verbose_name='활성화')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = '당직의사'
        verbose_name_plural = '당직의사'
        ordering = ['name']

    def __str__(self):
        return self.name


class PAMapping(models.Model):
    """PA 매핑 모델 - 날짜 + 슬롯명 + 교수명 → 담당자 매핑"""
    date = models.DateField(verbose_name='날짜', null=True, blank=True)  # null이면 상시 적용
    department = models.CharField(max_length=100, verbose_name='진료과', default='')
    slot_name = models.CharField(max_length=100, verbose_name='당직의사')  # DAY PA, EVENING PA 등
    professor_name = models.CharField(max_length=100, verbose_name='교수명')
    staff_name = models.CharField(max_length=100, verbose_name='담당자')
    phone = models.CharField(max_length=20, blank=True, null=True, verbose_name='연락처')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'PA 매핑'
        verbose_name_plural = 'PA 매핑'
        unique_together = ['date', 'department', 'slot_name', 'professor_name']
        ordering = ['-date', 'department', 'slot_name', 'professor_name']

    def __str__(self):
        date_str = str(self.date) if self.date else '상시'
        return f"[{date_str}] [{self.department}] {self.slot_name} - {self.professor_name} → {self.staff_name}"


class TimeSlot(models.Model):
    """시간대 모델"""
    department = models.CharField(max_length=100, blank=True, null=True, verbose_name='소속 진료과')
    start_time = models.TimeField(verbose_name='시작시간')
    end_time = models.TimeField(verbose_name='종료시간')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = '시간대'
        verbose_name_plural = '시간대'
        ordering = ['department', 'start_time']

    @property
    def is_overnight(self):
        """종료시간이 시작시간보다 이르거나 같으면 익일"""
        return self.end_time <= self.start_time

    def __str__(self):
        prefix = f"[{self.department}] " if self.department else ""
        suffix = " (익일)" if self.is_overnight else ""
        return f"{prefix}{self.start_time.strftime('%H:%M')}-{self.end_time.strftime('%H:%M')}{suffix}"
    
    @property
    def name(self):
        suffix = " (익일)" if self.is_overnight else ""
        return f"{self.start_time.strftime('%H:%M')}-{self.end_time.strftime('%H:%M')}{suffix}"


class DutyRecord(models.Model):
    """당직 레코드 모델"""
    DUTY_TYPE_CHOICES = [
        ('regular', '정규 당직'),
        ('pa', 'PA'),
        ('oncall', 'On call'),
        ('backup', '백업'),
    ]

    date = models.DateField(verbose_name='날짜')
    department_name = models.CharField(max_length=100, verbose_name='진료과명', default='미지정')
    time_slot = models.CharField(max_length=50, verbose_name='시간대', default='8A-8A')  # 8A-5P, 5P-8A 등
    employee = models.CharField(max_length=100, verbose_name='담당자')
    duty_type = models.CharField(
        max_length=20, 
        choices=DUTY_TYPE_CHOICES, 
        default='regular',
        verbose_name='당직 유형'
    )
    phone = models.CharField(max_length=20, blank=True, null=True, verbose_name='연락처')
    note = models.TextField(blank=True, null=True, verbose_name='비고')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # 이전 버전 호환성을 위한 필드
    time = models.TimeField(verbose_name='시간', null=True, blank=True)
    role = models.CharField(max_length=100, verbose_name='직책', default='당직의')

    class Meta:
        verbose_name = '당직 레코드'
        verbose_name_plural = '당직 레코드'
        ordering = ['-date', 'department_name', 'time_slot']
        indexes = [
            models.Index(fields=['date']),
            models.Index(fields=['employee']),
            models.Index(fields=['department_name']),
        ]

    def __str__(self):
        return f"{self.date} {self.department_name} {self.time_slot} - {self.employee}"

    def to_chunk_text(self) -> str:
        """청크 텍스트 형식으로 변환"""
        duty_type_display = dict(self.DUTY_TYPE_CHOICES).get(self.duty_type, '당직')
        
        text = f"{self.date} {self.department_name} {self.time_slot} 당직자는 {self.employee}입니다."
        
        if self.duty_type != 'regular':
            text += f" ({duty_type_display})"
        
        if self.phone:
            text += f" 연락처: {self.phone}"
        return text

    def to_metadata(self) -> dict:
        """메타데이터 딕셔너리로 변환"""
        return {
            'date': str(self.date),
            'department': self.department_name,
            'time_slot': self.time_slot,
            'employee': self.employee,
            'duty_type': self.duty_type,
            'phone': self.phone or '',
            'note': self.note or '',
        }


class IngestionLog(models.Model):
    """Ingestion 로그 모델"""
    STATUS_CHOICES = [
        ('pending', '대기 중'),
        ('running', '실행 중'),
        ('completed', '완료'),
        ('failed', '실패'),
    ]

    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    records_processed = models.IntegerField(default=0)
    error_message = models.TextField(blank=True, null=True)

    class Meta:
        verbose_name = 'Ingestion 로그'
        verbose_name_plural = 'Ingestion 로그'
        ordering = ['-started_at']

    def __str__(self):
        return f"Ingestion {self.started_at} - {self.status}"


class QueryLog(models.Model):
    """질의 로그 모델"""
    query = models.TextField(verbose_name='질문')
    response = models.TextField(verbose_name='응답')
    retrieved_chunks = models.JSONField(default=list, verbose_name='검색된 청크')
    processing_time = models.FloatField(verbose_name='처리 시간(초)')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = '질의 로그'
        verbose_name_plural = '질의 로그'
        ordering = ['-created_at']

    def __str__(self):
        return f"Query: {self.query[:50]}..."


class PhonebookRecord(models.Model):
    """병원 원내 전화번호부 모델"""
    section = models.CharField(max_length=100, blank=True, default='', verbose_name='부서/센터')
    division = models.CharField(max_length=100, blank=True, default='', verbose_name='기관')
    team = models.CharField(max_length=100, blank=True, default='', verbose_name='팀')
    role = models.CharField(max_length=200, verbose_name='역할/직위')
    ext = models.CharField(max_length=50, verbose_name='내선번호')
    location = models.CharField(max_length=50, blank=True, default='', verbose_name='위치(층)')
    full_phone = models.CharField(max_length=50, blank=True, default='', verbose_name='전체 전화번호')
    block = models.CharField(max_length=10, blank=True, default='', verbose_name='블록')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = '전화번호부'
        verbose_name_plural = '전화번호부'
        ordering = ['section', 'role']
        indexes = [
            models.Index(fields=['section']),
            models.Index(fields=['role']),
            models.Index(fields=['ext']),
            models.Index(fields=['division']),
        ]

    def __str__(self):
        if self.section:
            return f"{self.section} - {self.role}: {self.ext}"
        elif self.division:
            return f"{self.division} - {self.role}: {self.ext}"
        return f"{self.role}: {self.ext}"

    def to_display_text(self) -> str:
        """표시용 텍스트로 변환"""
        parts = []
        if self.division:
            parts.append(self.division)
        if self.section:
            parts.append(self.section)
        if self.location:
            parts.append(f"({self.location})")
        
        prefix = " ".join(parts)
        if prefix:
            return f"{prefix} {self.role} 전화번호: {self.ext}"
        return f"{self.role} 전화번호: {self.ext}"
