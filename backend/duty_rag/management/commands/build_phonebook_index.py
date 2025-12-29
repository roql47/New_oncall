"""
전화번호부 벡터 인덱스 빌드 관리 명령어
"""
import os
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = '전화번호부 FAISS 벡터 인덱스를 빌드합니다.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--file',
            type=str,
            default='data/CAUHS_phonebook_rag.jsonl',
            help='JSONL 파일 경로 (기본값: data/CAUHS_phonebook_rag.jsonl)'
        )

    def handle(self, *args, **options):
        from duty_rag.rag.phonebook_vectorstore import get_phonebook_vectorstore
        
        file_path = options['file']

        # 절대 경로가 아니면 backend 폴더 기준으로 변환
        if not os.path.isabs(file_path):
            base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
            file_path = os.path.join(base_dir, file_path)

        if not os.path.exists(file_path):
            self.stderr.write(self.style.ERROR(f'파일을 찾을 수 없습니다: {file_path}'))
            return

        self.stdout.write(f'벡터 인덱스 빌드 시작: {file_path}')
        
        vectorstore = get_phonebook_vectorstore()
        
        success = vectorstore.build_index(file_path)
        
        if success:
            status = vectorstore.get_status()
            self.stdout.write(self.style.SUCCESS('하이브리드 인덱스 빌드 완료!'))
            self.stdout.write(f'  - 문서 수: {status["total_documents"]}개')
            self.stdout.write(f'  - FAISS 벡터: {status["faiss_index_size"]}개')
            self.stdout.write(f'  - BM25: {"준비됨" if status["bm25_ready"] else "없음"}')
            self.stdout.write(f'  - 검색 방식: {status["search_type"]}')
        else:
            self.stderr.write(self.style.ERROR('인덱스 빌드 실패'))

