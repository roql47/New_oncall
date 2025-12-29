"""
Data Loader for Hospital Duty RAG System.
Supports CSV, Excel, and PDF file formats.
"""
import os
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional
from datetime import datetime, date, time
import pandas as pd

logger = logging.getLogger(__name__)


class DutyDataLoader:
    """당직표 데이터 로더 클래스"""

    SUPPORTED_EXTENSIONS = {'.csv', '.xlsx', '.xls'}

    # 예상 컬럼 매핑 (다양한 형식 지원)
    COLUMN_MAPPINGS = {
        'date': ['date', '날짜', 'duty_date', '당직일', '일자'],
        'time': ['time', '시간', 'duty_time', '당직시간', '시작시간'],
        'employee': ['employee', '직원', 'name', '이름', '당직자', '직원명', '성명'],
        'department': ['department', '부서', 'dept', '소속', '부서명', '진료과'],
        'role': ['role', '직책', 'position', '직위', '직급'],
    }

    def __init__(self, data_dir: Optional[Path] = None):
        """
        Args:
            data_dir: 데이터 파일이 있는 디렉토리 경로
        """
        if data_dir is None:
            from django.conf import settings
            self.data_dir = settings.RAG_CONFIG['DATA_DIR']
        else:
            self.data_dir = Path(data_dir)

    def load_all_files(self) -> List[Dict[str, Any]]:
        """
        데이터 디렉토리의 모든 지원 파일을 로드합니다.

        Returns:
            List[Dict]: 로드된 모든 당직 레코드
        """
        all_records = []

        if not self.data_dir.exists():
            logger.warning(f"Data directory not found: {self.data_dir}")
            return all_records

        for file_path in self.data_dir.iterdir():
            if file_path.suffix.lower() in self.SUPPORTED_EXTENSIONS:
                try:
                    records = self.load_file(file_path)
                    all_records.extend(records)
                    logger.info(f"Loaded {len(records)} records from {file_path.name}")
                except Exception as e:
                    logger.error(f"Error loading {file_path}: {e}")

        return all_records

    def load_file(self, file_path: Path) -> List[Dict[str, Any]]:
        """
        단일 파일을 로드합니다.

        Args:
            file_path: 파일 경로

        Returns:
            List[Dict]: 당직 레코드 목록
        """
        file_path = Path(file_path)
        suffix = file_path.suffix.lower()

        if suffix == '.csv':
            return self._load_csv(file_path)
        elif suffix in {'.xlsx', '.xls'}:
            return self._load_excel(file_path)
        else:
            raise ValueError(f"Unsupported file format: {suffix}")

    def _load_csv(self, file_path: Path) -> List[Dict[str, Any]]:
        """CSV 파일 로드"""
        # 다양한 인코딩 시도
        encodings = ['utf-8', 'cp949', 'euc-kr', 'utf-8-sig']

        df = None
        for encoding in encodings:
            try:
                df = pd.read_csv(file_path, encoding=encoding)
                break
            except UnicodeDecodeError:
                continue

        if df is None:
            raise ValueError(f"Unable to decode CSV file: {file_path}")

        return self._process_dataframe(df)

    def _load_excel(self, file_path: Path) -> List[Dict[str, Any]]:
        """Excel 파일 로드"""
        df = pd.read_excel(file_path)
        return self._process_dataframe(df)

    def _process_dataframe(self, df: pd.DataFrame) -> List[Dict[str, Any]]:
        """
        DataFrame을 당직 레코드로 변환합니다.

        Args:
            df: pandas DataFrame

        Returns:
            List[Dict]: 당직 레코드 목록
        """
        # 컬럼명 정규화 (소문자, 공백 제거)
        df.columns = df.columns.str.lower().str.strip()

        # 컬럼 매핑
        column_map = self._map_columns(df.columns.tolist())

        records = []
        for _, row in df.iterrows():
            try:
                record = self._parse_row(row, column_map)
                if record:
                    records.append(record)
            except Exception as e:
                logger.warning(f"Error parsing row: {e}")
                continue

        return records

    def _map_columns(self, columns: List[str]) -> Dict[str, str]:
        """
        실제 컬럼명을 표준 컬럼명으로 매핑합니다.

        Args:
            columns: 실제 컬럼명 목록

        Returns:
            Dict: 표준 컬럼명 -> 실제 컬럼명 매핑
        """
        column_map = {}

        for standard_name, possible_names in self.COLUMN_MAPPINGS.items():
            for col in columns:
                if col.lower().strip() in [name.lower() for name in possible_names]:
                    column_map[standard_name] = col
                    break

        return column_map

    def _parse_row(self, row: pd.Series, column_map: Dict[str, str]) -> Optional[Dict[str, Any]]:
        """
        단일 행을 파싱합니다.

        Args:
            row: pandas Series
            column_map: 컬럼 매핑

        Returns:
            Dict: 당직 레코드 또는 None
        """
        # 필수 필드 확인
        required_fields = ['date', 'employee']
        for field in required_fields:
            if field not in column_map:
                return None

        # 날짜 파싱
        date_value = row.get(column_map.get('date'))
        if pd.isna(date_value):
            return None

        parsed_date = self._parse_date(date_value)
        if parsed_date is None:
            return None

        # 시간 파싱
        time_value = row.get(column_map.get('time')) if 'time' in column_map else '09:00'
        parsed_time = self._parse_time(time_value)

        # 레코드 생성
        record = {
            'date': parsed_date,
            'time': parsed_time,
            'employee': str(row.get(column_map.get('employee', ''), '')).strip(),
            'department': str(row.get(column_map.get('department', ''), '미지정')).strip() or '미지정',
            'role': str(row.get(column_map.get('role', ''), '미지정')).strip() or '미지정',
        }

        # 빈 직원명 필터링
        if not record['employee'] or record['employee'] == 'nan':
            return None

        return record

    def _parse_date(self, value: Any) -> Optional[date]:
        """날짜 값을 파싱합니다."""
        if isinstance(value, date):
            return value
        if isinstance(value, datetime):
            return value.date()
        if isinstance(value, pd.Timestamp):
            return value.date()

        # 문자열 파싱
        if isinstance(value, str):
            date_formats = [
                '%Y-%m-%d',
                '%Y/%m/%d',
                '%Y.%m.%d',
                '%d-%m-%Y',
                '%d/%m/%Y',
                '%Y년 %m월 %d일',
                '%Y%m%d',
            ]
            for fmt in date_formats:
                try:
                    return datetime.strptime(value.strip(), fmt).date()
                except ValueError:
                    continue

        return None

    def _parse_time(self, value: Any) -> time:
        """시간 값을 파싱합니다."""
        if isinstance(value, time):
            return value
        if isinstance(value, datetime):
            return value.time()
        if isinstance(value, pd.Timestamp):
            return value.time()

        # 문자열 파싱
        if isinstance(value, str):
            time_formats = ['%H:%M', '%H:%M:%S', '%H시 %M분', '%H시']
            for fmt in time_formats:
                try:
                    return datetime.strptime(value.strip(), fmt).time()
                except ValueError:
                    continue

        # 기본값
        return time(9, 0)





