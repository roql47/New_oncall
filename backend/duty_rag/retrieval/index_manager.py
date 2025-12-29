"""
Index Manager for Hospital Duty RAG System.
Manages the creation and update of FAISS and BM25 indices.
"""
import logging
from typing import List, Dict, Any

from .bm25_retriever import BM25Retriever
from .faiss_retriever import FAISSRetriever

logger = logging.getLogger(__name__)


class IndexManager:
    """인덱스 관리자 클래스"""

    def __init__(self):
        """IndexManager 초기화"""
        self.bm25_retriever = BM25Retriever()
        self.faiss_retriever = FAISSRetriever()

    def update_indices(self, texts: List[str], metadatas: List[Dict[str, Any]]):
        """
        모든 인덱스를 업데이트합니다.

        Args:
            texts: 문서 텍스트 목록
            metadatas: 메타데이터 목록
        """
        logger.info(f"Updating indices with {len(texts)} documents...")

        # BM25 인덱스 업데이트
        logger.info("Building BM25 index...")
        self.bm25_retriever.build_index(texts, metadatas)

        # FAISS 인덱스 업데이트
        logger.info("Building FAISS index...")
        self.faiss_retriever.build_index(texts, metadatas)

        logger.info("All indices updated successfully")

    def reload_indices(self):
        """
        저장된 인덱스를 다시 로드합니다.
        """
        logger.info("Reloading indices...")

        self.bm25_retriever = BM25Retriever()
        self.faiss_retriever = FAISSRetriever()

        logger.info("Indices reloaded")

    def get_status(self) -> Dict[str, Any]:
        """
        인덱스 상태를 반환합니다.

        Returns:
            Dict: 인덱스 상태 정보
        """
        return {
            'bm25': {
                'initialized': self.bm25_retriever.is_initialized(),
                'document_count': self.bm25_retriever.get_document_count(),
            },
            'faiss': {
                'initialized': self.faiss_retriever.is_initialized(),
                'document_count': self.faiss_retriever.get_document_count(),
            },
        }

    def clear_indices(self):
        """
        모든 인덱스를 초기화합니다.
        """
        import os

        # BM25 인덱스 삭제
        if self.bm25_retriever.index_path.exists():
            os.remove(self.bm25_retriever.index_path)

        # FAISS 인덱스 삭제
        faiss_index_file = self.faiss_retriever.index_path / 'index.faiss'
        if faiss_index_file.exists():
            os.remove(faiss_index_file)

        if self.faiss_retriever.chunks_path.exists():
            os.remove(self.faiss_retriever.chunks_path)

        logger.info("All indices cleared")





