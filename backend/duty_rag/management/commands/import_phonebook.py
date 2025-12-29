"""
전화번호부 JSONL 데이터를 DB에 임포트하는 관리 명령어
"""
import json
import os
import re
from django.core.management.base import BaseCommand
from duty_rag.models import PhonebookRecord


class Command(BaseCommand):
    help = '전화번호부 JSONL 파일을 DB에 임포트합니다.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--file',
            type=str,
            default='data/CAUHS_phonebook_rag.jsonl',
            help='JSONL 파일 경로 (기본값: data/CAUHS_phonebook_rag.jsonl)'
        )
        parser.add_argument(
            '--clear',
            action='store_true',
            help='임포트 전 기존 데이터 삭제'
        )

    def _parse_section_location(self, section_str: str) -> tuple:
        """섹션에서 위치 정보 추출: '부정맥센터 [1F]' -> ('부정맥센터', '1F')"""
        if not section_str:
            return ('', '')
        
        match = re.match(r'^(.+?)\s*\[([^\]]+)\]$', section_str)
        if match:
            return (match.group(1).strip(), match.group(2).strip())
        return (section_str.strip(), '')

    def handle(self, *args, **options):
        file_path = options['file']
        clear = options['clear']

        # 절대 경로가 아니면 backend 폴더 기준으로 변환
        if not os.path.isabs(file_path):
            base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
            file_path = os.path.join(base_dir, file_path)

        if not os.path.exists(file_path):
            self.stderr.write(self.style.ERROR(f'파일을 찾을 수 없습니다: {file_path}'))
            return

        # 기존 데이터 삭제
        if clear:
            deleted_count = PhonebookRecord.objects.count()
            PhonebookRecord.objects.all().delete()
            self.stdout.write(self.style.WARNING(f'기존 데이터 {deleted_count}개 삭제됨'))

        # JSONL 파일 읽기 및 임포트
        imported_count = 0
        skipped_count = 0
        error_count = 0

        with open(file_path, 'r', encoding='utf-8') as f:
            for line_num, line in enumerate(f, 1):
                line = line.strip()
                if not line:
                    continue

                try:
                    data = json.loads(line)
                    metadata = data.get('metadata', {})

                    # 새 형식: section, department, phones
                    section_raw = metadata.get('section', '')
                    role = metadata.get('department', '')
                    phones = metadata.get('phones', [])
                    
                    # 섹션에서 위치 정보 분리
                    section, location = self._parse_section_location(section_raw)
                    
                    # 전화번호 추출 (첫 번째 값 사용)
                    ext = phones[0] if phones else ''

                    if not role or not ext:
                        skipped_count += 1
                        continue

                    # 중복 확인 (section + role + ext 조합으로)
                    exists = PhonebookRecord.objects.filter(
                        section=section,
                        role=role,
                        ext=ext
                    ).exists()

                    if exists:
                        skipped_count += 1
                        continue

                    # 레코드 생성
                    PhonebookRecord.objects.create(
                        section=section,
                        division='',
                        team='',
                        role=role,
                        ext=ext,
                        location=location,
                        full_phone='',
                        block='',
                    )
                    imported_count += 1

                except json.JSONDecodeError as e:
                    self.stderr.write(self.style.ERROR(f'라인 {line_num} JSON 파싱 오류: {e}'))
                    error_count += 1
                except Exception as e:
                    self.stderr.write(self.style.ERROR(f'라인 {line_num} 처리 오류: {e}'))
                    error_count += 1

        # 결과 출력
        self.stdout.write(self.style.SUCCESS(f'임포트 완료!'))
        self.stdout.write(f'  - 임포트: {imported_count}개')
        self.stdout.write(f'  - 스킵 (중복/빈값): {skipped_count}개')
        if error_count > 0:
            self.stdout.write(self.style.WARNING(f'  - 오류: {error_count}개'))
        
        total = PhonebookRecord.objects.count()
        self.stdout.write(f'  - 전체 레코드 수: {total}개')

