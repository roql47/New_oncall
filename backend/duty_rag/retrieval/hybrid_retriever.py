"""
Hybrid Retriever for Hospital Duty RAG System.
Combines FAISS (semantic) and BM25 (keyword) search with weighted scoring.
"""
import asyncio
import logging
from typing import List, Dict, Any, Tuple, Optional
from dataclasses import dataclass

from .bm25_retriever import BM25Retriever
from .faiss_retriever import FAISSRetriever

logger = logging.getLogger(__name__)


@dataclass
class SearchResult:
    """검색 결과 데이터 클래스"""
    text: str
    metadata: Dict[str, Any]
    score: float
    faiss_score: float = 0.0
    bm25_score: float = 0.0

    def to_dict(self) -> Dict[str, Any]:
        """딕셔너리로 변환"""
        return {
            'text': self.text,
            'metadata': self.metadata,
            'score': self.score,
            'faiss_score': self.faiss_score,
            'bm25_score': self.bm25_score,
        }


class HybridRetriever:
    """
    FAISS + BM25 하이브리드 검색 리트리버
    
    점수 계산 방식:
    score = w1 * faiss_score + w2 * bm25_score
    (w1=0.6, w2=0.4 기본값)
    """

    def __init__(
        self,
        faiss_weight: float = 0.6,
        bm25_weight: float = 0.4,
        bm25_retriever: Optional[BM25Retriever] = None,
        faiss_retriever: Optional[FAISSRetriever] = None,
    ):
        """
        Args:
            faiss_weight: FAISS 점수 가중치 (기본값: 0.6)
            bm25_weight: BM25 점수 가중치 (기본값: 0.4)
            bm25_retriever: BM25 리트리버 인스턴스
            faiss_retriever: FAISS 리트리버 인스턴스
        """
        self.faiss_weight = faiss_weight
        self.bm25_weight = bm25_weight

        # 설정에서 가중치 로드
        try:
            from django.conf import settings
            weights = settings.RAG_CONFIG.get('HYBRID_WEIGHTS', {})
            self.faiss_weight = weights.get('faiss', faiss_weight)
            self.bm25_weight = weights.get('bm25', bm25_weight)
        except Exception:
            pass

        self.bm25_retriever = bm25_retriever or BM25Retriever()
        self.faiss_retriever = faiss_retriever or FAISSRetriever()

    def _normalize_scores(
        self,
        results: List[Tuple[str, Dict[str, Any], float]]
    ) -> List[Tuple[str, Dict[str, Any], float]]:
        """
        점수를 0-1 범위로 정규화합니다.

        Args:
            results: (텍스트, 메타데이터, 점수) 튜플 목록

        Returns:
            정규화된 결과 목록
        """
        if not results:
            return []

        scores = [r[2] for r in results]
        min_score = min(scores)
        max_score = max(scores)

        if max_score == min_score:
            # 모든 점수가 같은 경우
            return [(r[0], r[1], 1.0) for r in results]

        normalized = []
        for text, metadata, score in results:
            norm_score = (score - min_score) / (max_score - min_score)
            normalized.append((text, metadata, norm_score))

        return normalized

    def _merge_results(
        self,
        faiss_results: List[Tuple[str, Dict[str, Any], float]],
        bm25_results: List[Tuple[str, Dict[str, Any], float]],
        top_k: int,
    ) -> List[SearchResult]:
        """
        FAISS와 BM25 결과를 병합합니다.

        Args:
            faiss_results: FAISS 검색 결과
            bm25_results: BM25 검색 결과
            top_k: 반환할 결과 수

        Returns:
            List[SearchResult]: 병합된 결과
        """
        # 점수 정규화
        norm_faiss = self._normalize_scores(faiss_results)
        norm_bm25 = self._normalize_scores(bm25_results)

        # 결과를 딕셔너리로 변환 (키: 텍스트)
        merged: Dict[str, SearchResult] = {}

        # FAISS 결과 추가
        for text, metadata, score in norm_faiss:
            key = text[:100]  # 텍스트 앞부분을 키로 사용
            if key not in merged:
                merged[key] = SearchResult(
                    text=text,
                    metadata=metadata,
                    score=0.0,
                    faiss_score=score,
                    bm25_score=0.0,
                )
            else:
                merged[key].faiss_score = score

        # BM25 결과 추가
        for text, metadata, score in norm_bm25:
            key = text[:100]
            if key not in merged:
                merged[key] = SearchResult(
                    text=text,
                    metadata=metadata,
                    score=0.0,
                    faiss_score=0.0,
                    bm25_score=score,
                )
            else:
                merged[key].bm25_score = score

        # 하이브리드 점수 계산
        for result in merged.values():
            result.score = (
                self.faiss_weight * result.faiss_score +
                self.bm25_weight * result.bm25_score
            )

        # 점수 기준 정렬 및 상위 k개 반환
        sorted_results = sorted(merged.values(), key=lambda x: x.score, reverse=True)
        return sorted_results[:top_k]

    def search(self, query: str, top_k: int = 5) -> List[SearchResult]:
        """
        동기 하이브리드 검색을 수행합니다.

        Args:
            query: 검색 쿼리
            top_k: 반환할 결과 수

        Returns:
            List[SearchResult]: 검색 결과
        """
        # 각 리트리버에서 더 많은 결과 가져오기 (병합 후 필터링)
        fetch_k = top_k * 2

        faiss_results = self.faiss_retriever.search(query, fetch_k)
        bm25_results = self.bm25_retriever.search(query, fetch_k)

        return self._merge_results(faiss_results, bm25_results, top_k)

    async def asearch(self, query: str, top_k: int = 5) -> List[SearchResult]:
        """
        비동기 하이브리드 검색을 수행합니다.
        BM25와 FAISS 검색을 병렬로 실행합니다.

        Args:
            query: 검색 쿼리
            top_k: 반환할 결과 수

        Returns:
            List[SearchResult]: 검색 결과
        """
        fetch_k = top_k * 2

        # 병렬 검색 실행
        faiss_task = self.faiss_retriever.asearch(query, fetch_k)
        bm25_task = self.bm25_retriever.asearch(query, fetch_k)

        # 동시 실행
        faiss_results, bm25_results = await asyncio.gather(faiss_task, bm25_task)

        return self._merge_results(faiss_results, bm25_results, top_k)

    def is_initialized(self) -> bool:
        """인덱스가 초기화되었는지 확인합니다."""
        return (
            self.faiss_retriever.is_initialized() and
            self.bm25_retriever.is_initialized()
        )

    def get_status(self) -> Dict[str, Any]:
        """검색기 상태를 반환합니다."""
        return {
            'faiss': {
                'initialized': self.faiss_retriever.is_initialized(),
                'document_count': self.faiss_retriever.get_document_count(),
            },
            'bm25': {
                'initialized': self.bm25_retriever.is_initialized(),
                'document_count': self.bm25_retriever.get_document_count(),
            },
            'weights': {
                'faiss': self.faiss_weight,
                'bm25': self.bm25_weight,
            },
        }





