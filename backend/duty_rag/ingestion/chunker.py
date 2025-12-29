"""
Smart Chunker for Hospital Duty RAG System.
Creates semantic chunks from duty records with structured metadata.
"""
import logging
from typing import List, Dict, Any, Tuple
from dataclasses import dataclass

logger = logging.getLogger(__name__)


@dataclass
class DutyChunk:
    """당직 청크 데이터 클래스"""
    text: str
    metadata: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        """딕셔너리로 변환"""
        return {
            'text': self.text,
            'metadata': self.metadata,
        }


class SmartChunker:
    """
    스마트 청킹 클래스
    
    규칙:
    - 당직 레코드 1건 = 1 청크
    - 진료과/시간대/담당자가 전부 포함된 완전한 단위만 청크로 사용
    """

    DUTY_TYPE_LABELS = {
        'regular': '정규 당직',
        'pa': 'PA',
        'oncall': 'On call',
        'backup': '백업',
    }

    def __init__(self):
        """SmartChunker 초기화"""
        pass

    def create_chunks_from_db(self) -> List[DutyChunk]:
        """
        데이터베이스의 당직 레코드를 청크로 변환합니다.

        Returns:
            List[DutyChunk]: 청크 목록
        """
        from duty_rag.models import DutyRecord

        records = DutyRecord.objects.all()
        chunks = []

        for record in records:
            try:
                chunk = self._create_chunk_from_model(record)
                if chunk:
                    chunks.append(chunk)
            except Exception as e:
                logger.warning(f"Error creating chunk for record {record.id}: {e}")
                continue

        logger.info(f"Created {len(chunks)} chunks from {records.count()} records")
        return chunks

    def _create_chunk_from_model(self, record) -> DutyChunk:
        """
        모델 인스턴스를 청크로 변환합니다.

        Args:
            record: DutyRecord 모델 인스턴스

        Returns:
            DutyChunk: 생성된 청크
        """
        date_str = str(record.date)
        department = record.department_name
        time_slot = record.time_slot
        employee = record.employee
        duty_type = record.duty_type
        duty_type_label = self.DUTY_TYPE_LABELS.get(duty_type, '당직')
        phone = record.phone or ''
        note = record.note or ''

        # 기본 청크 텍스트
        chunk_text = f"{date_str} {department} {time_slot} 당직자는 {employee}입니다."
        
        if duty_type != 'regular':
            chunk_text += f" ({duty_type_label})"
        
        if phone:
            chunk_text += f" 연락처: {phone}"

        # 추가 컨텍스트 (검색 성능 향상)
        additional_context = [
            f"{date_str} {department} 당직 담당자: {employee}",
            f"{employee}의 {date_str} {department} 당직",
            f"{date_str}에 {department}에서 {time_slot} 당직 근무하는 {employee}",
        ]

        if duty_type == 'oncall':
            additional_context.append(f"{date_str} {department} 온콜 담당: {employee}")
        elif duty_type == 'pa':
            additional_context.append(f"{date_str} {department} PA: {employee}")

        # 메타데이터
        metadata = {
            'date': date_str,
            'department': department,
            'time_slot': time_slot,
            'employee': employee,
            'duty_type': duty_type,
            'duty_type_label': duty_type_label,
            'phone': phone,
            'note': note,
        }

        # 최종 청크 텍스트
        full_text = chunk_text + ' ' + ' '.join(additional_context)

        return DutyChunk(text=full_text, metadata=metadata)

    def create_chunks(self, records: List[Dict[str, Any]]) -> List[DutyChunk]:
        """
        당직 레코드 딕셔너리 목록을 청크로 변환합니다.

        Args:
            records: 당직 레코드 목록

        Returns:
            List[DutyChunk]: 청크 목록
        """
        chunks = []

        for record in records:
            try:
                chunk = self._create_single_chunk(record)
                if chunk:
                    chunks.append(chunk)
            except Exception as e:
                logger.warning(f"Error creating chunk for record: {e}")
                continue

        logger.info(f"Created {len(chunks)} chunks from {len(records)} records")
        return chunks

    def _create_single_chunk(self, record: Dict[str, Any]) -> DutyChunk:
        """
        단일 레코드를 청크로 변환합니다.

        Args:
            record: 당직 레코드

        Returns:
            DutyChunk: 생성된 청크
        """
        date_str = str(record.get('date', ''))
        department = record.get('department_name', record.get('department', '미지정'))
        time_slot = record.get('time_slot', record.get('time', '8A-8A'))
        employee = record.get('employee', '')
        duty_type = record.get('duty_type', 'regular')
        duty_type_label = self.DUTY_TYPE_LABELS.get(duty_type, '당직')
        phone = record.get('phone', '')
        note = record.get('note', '')

        # 기본 청크 텍스트
        chunk_text = f"{date_str} {department} {time_slot} 당직자는 {employee}입니다."
        
        if duty_type != 'regular':
            chunk_text += f" ({duty_type_label})"
        
        if phone:
            chunk_text += f" 연락처: {phone}"

        # 추가 컨텍스트
        additional_context = [
            f"{date_str} {department} 당직 담당자: {employee}",
            f"{employee}의 {date_str} {department} 당직",
        ]

        # 메타데이터
        metadata = {
            'date': date_str,
            'department': department,
            'time_slot': str(time_slot),
            'employee': employee,
            'duty_type': duty_type,
            'duty_type_label': duty_type_label,
            'phone': phone,
            'note': note,
        }

        full_text = chunk_text + ' ' + ' '.join(additional_context)

        return DutyChunk(text=full_text, metadata=metadata)

    def chunks_to_texts_and_metadatas(self, chunks: List[DutyChunk]) -> Tuple[List[str], List[Dict[str, Any]]]:
        """
        청크 목록을 텍스트와 메타데이터 목록으로 분리합니다.

        Args:
            chunks: 청크 목록

        Returns:
            Tuple[List[str], List[Dict]]: (텍스트 목록, 메타데이터 목록)
        """
        texts = [chunk.text for chunk in chunks]
        metadatas = [chunk.metadata for chunk in chunks]
        return texts, metadatas
