"""
BM25 Retriever for Hospital Duty RAG System.
Provides keyword-based precise search using BM25 algorithm.
"""
import asyncio
import pickle
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional, Tuple
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from rank_bm25 import BM25Okapi

logger = logging.getLogger(__name__)

# Thread pool for async operations
_executor = ThreadPoolExecutor(max_workers=4)


class BM25Retriever:
    """BM25 기반 키워드 검색 리트리버"""

    def __init__(self, index_path: Optional[Path] = None):
        """
        Args:
            index_path: BM25 인덱스 파일 경로
        """
        if index_path is None:
            from django.conf import settings
            self.index_path = settings.RAG_CONFIG['BM25_INDEX_PATH']
        else:
            self.index_path = Path(index_path)

        self.bm25: Optional[BM25Okapi] = None
        self.texts: List[str] = []
        self.metadatas: List[Dict[str, Any]] = []
        self.tokenized_corpus: List[List[str]] = []

        # 인덱스 로드 시도
        self._load_index()

    def _load_index(self):
        """저장된 인덱스를 로드합니다."""
        if self.index_path.exists():
            try:
                with open(self.index_path, 'rb') as f:
                    data = pickle.load(f)
                    self.bm25 = data.get('bm25')
                    self.texts = data.get('texts', [])
                    self.metadatas = data.get('metadatas', [])
                    self.tokenized_corpus = data.get('tokenized_corpus', [])
                logger.info(f"Loaded BM25 index with {len(self.texts)} documents")
            except Exception as e:
                logger.error(f"Error loading BM25 index: {e}")
                self.bm25 = None

    def save_index(self):
        """인덱스를 파일에 저장합니다."""
        self.index_path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.index_path, 'wb') as f:
            pickle.dump({
                'bm25': self.bm25,
                'texts': self.texts,
                'metadatas': self.metadatas,
                'tokenized_corpus': self.tokenized_corpus,
            }, f)
        logger.info(f"Saved BM25 index with {len(self.texts)} documents")

    def build_index(self, texts: List[str], metadatas: List[Dict[str, Any]]):
        """
        새로운 인덱스를 구축합니다.

        Args:
            texts: 문서 텍스트 목록
            metadatas: 메타데이터 목록
        """
        self.texts = texts
        self.metadatas = metadatas

        # 한글 토크나이저 적용
        self.tokenized_corpus = [self._tokenize(text) for text in texts]

        # BM25 인덱스 생성
        self.bm25 = BM25Okapi(self.tokenized_corpus)

        # 저장
        self.save_index()
        logger.info(f"Built BM25 index with {len(texts)} documents")

    def _tokenize(self, text: str) -> List[str]:
        """
        텍스트를 토큰화합니다.
        한글과 영어 모두 처리합니다.

        Args:
            text: 입력 텍스트

        Returns:
            List[str]: 토큰 목록
        """
        # 간단한 공백 기반 토크나이징 + 한글 형태소 분리
        # 더 정교한 토크나이징이 필요하면 konlpy 등 사용 가능
        import re

        # 특수문자 제거 및 공백으로 분리
        text = text.lower()
        # 한글, 영문, 숫자만 유지
        text = re.sub(r'[^\w\s가-힣]', ' ', text)
        tokens = text.split()

        # 추가: 연속된 한글을 문자 단위로도 분리 (n-gram 효과)
        additional_tokens = []
        for token in tokens:
            if len(token) >= 2:
                # 2-gram 생성
                for i in range(len(token) - 1):
                    additional_tokens.append(token[i:i+2])

        return tokens + additional_tokens

    def search(self, query: str, top_k: int = 5) -> List[Tuple[str, Dict[str, Any], float]]:
        """
        동기 검색을 수행합니다.

        Args:
            query: 검색 쿼리
            top_k: 반환할 결과 수

        Returns:
            List[Tuple[str, Dict, float]]: (텍스트, 메타데이터, 점수) 튜플 목록
        """
        if self.bm25 is None or len(self.texts) == 0:
            logger.warning("BM25 index not initialized")
            return []

        # 쿼리 토크나이징
        tokenized_query = self._tokenize(query)

        # BM25 점수 계산
        scores = self.bm25.get_scores(tokenized_query)

        # 상위 k개 인덱스 추출
        top_indices = np.argsort(scores)[::-1][:top_k]

        results = []
        for idx in top_indices:
            if scores[idx] > 0:  # 점수가 0보다 큰 경우만
                results.append((
                    self.texts[idx],
                    self.metadatas[idx],
                    float(scores[idx])
                ))

        return results

    async def asearch(self, query: str, top_k: int = 5) -> List[Tuple[str, Dict[str, Any], float]]:
        """
        비동기 검색을 수행합니다.

        Args:
            query: 검색 쿼리
            top_k: 반환할 결과 수

        Returns:
            List[Tuple[str, Dict, float]]: (텍스트, 메타데이터, 점수) 튜플 목록
        """
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(_executor, self.search, query, top_k)

    def get_document_count(self) -> int:
        """인덱싱된 문서 수를 반환합니다."""
        return len(self.texts)

    def is_initialized(self) -> bool:
        """인덱스가 초기화되었는지 확인합니다."""
        return self.bm25 is not None and len(self.texts) > 0





