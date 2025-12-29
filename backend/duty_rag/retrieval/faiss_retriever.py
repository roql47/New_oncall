"""
FAISS Retriever for Hospital Duty RAG System.
Provides dense embedding-based semantic search using FAISS.
"""
import asyncio
import pickle
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional, Tuple
from concurrent.futures import ThreadPoolExecutor
import numpy as np

logger = logging.getLogger(__name__)

# Thread pool for async operations
_executor = ThreadPoolExecutor(max_workers=4)


class FAISSRetriever:
    """FAISS 기반 시맨틱 검색 리트리버"""

    def __init__(
        self,
        index_path: Optional[Path] = None,
        chunks_path: Optional[Path] = None,
    ):
        """
        Args:
            index_path: FAISS 인덱스 디렉토리 경로
            chunks_path: 청크 데이터 파일 경로
        """
        if index_path is None:
            from django.conf import settings
            self.index_path = settings.RAG_CONFIG['FAISS_INDEX_PATH']
            self.chunks_path = settings.RAG_CONFIG['CHUNKS_PATH']
        else:
            self.index_path = Path(index_path)
            self.chunks_path = chunks_path or self.index_path.parent / 'chunks.pkl'

        self.index = None
        self.texts: List[str] = []
        self.metadatas: List[Dict[str, Any]] = []
        self.embeddings: Optional[np.ndarray] = None
        self._embedding_model = None

        # 인덱스 로드 시도
        self._load_index()

    def _get_embedding_model(self):
        """임베딩 모델을 가져옵니다 (lazy loading)."""
        if self._embedding_model is None:
            from django.conf import settings
            
            use_local = settings.RAG_CONFIG.get('USE_LOCAL_EMBEDDING', False)
            
            if use_local:
                from sentence_transformers import SentenceTransformer
                model_name = settings.RAG_CONFIG.get('EMBEDDING_MODEL', 'sentence-transformers/all-MiniLM-L6-v2')
                # sentence-transformers/ 접두사 제거
                if model_name.startswith('sentence-transformers/'):
                    model_name = model_name.replace('sentence-transformers/', '')
                self._embedding_model = SentenceTransformer(model_name)
                self._use_local = True
            else:
                import google.generativeai as genai
                genai.configure(api_key=settings.GOOGLE_API_KEY)
                self._embedding_model = genai
                self._use_local = False
        return self._embedding_model

    def _load_index(self):
        """저장된 인덱스를 로드합니다."""
        try:
            import faiss

            index_file = self.index_path / 'index.faiss' if self.index_path.is_dir() else self.index_path
            
            if Path(index_file).exists() and self.chunks_path.exists():
                # FAISS 인덱스 로드
                self.index = faiss.read_index(str(index_file))

                # 청크 데이터 로드
                with open(self.chunks_path, 'rb') as f:
                    data = pickle.load(f)
                    self.texts = data.get('texts', [])
                    self.metadatas = data.get('metadatas', [])
                    self.embeddings = data.get('embeddings')

                logger.info(f"Loaded FAISS index with {len(self.texts)} documents")
        except Exception as e:
            logger.error(f"Error loading FAISS index: {e}")
            self.index = None

    def save_index(self):
        """인덱스를 파일에 저장합니다."""
        import faiss

        if self.index is None:
            logger.warning("No index to save")
            return

        # 디렉토리 생성
        self.index_path.mkdir(parents=True, exist_ok=True)

        # FAISS 인덱스 저장
        index_file = self.index_path / 'index.faiss'
        faiss.write_index(self.index, str(index_file))

        # 청크 데이터 저장
        self.chunks_path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.chunks_path, 'wb') as f:
            pickle.dump({
                'texts': self.texts,
                'metadatas': self.metadatas,
                'embeddings': self.embeddings,
            }, f)

        logger.info(f"Saved FAISS index with {len(self.texts)} documents")

    def _embed_texts(self, texts: List[str]) -> np.ndarray:
        """
        텍스트를 임베딩합니다.

        Args:
            texts: 텍스트 목록

        Returns:
            np.ndarray: 임베딩 벡터 배열
        """
        from django.conf import settings

        genai = self._get_embedding_model()
        model_name = settings.RAG_CONFIG.get('EMBEDDING_MODEL', 'models/text-embedding-004')

        embeddings = []
        batch_size = 100  # Google API 배치 크기 제한

        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            try:
                result = genai.embed_content(
                    model=model_name,
                    content=batch,
                    task_type="retrieval_document"
                )
                embeddings.extend(result['embedding'])
            except Exception as e:
                logger.error(f"Error embedding batch {i}: {e}")
                # 오류 발생 시 개별 처리
                for text in batch:
                    try:
                        result = genai.embed_content(
                            model=model_name,
                            content=text,
                            task_type="retrieval_document"
                        )
                        embeddings.append(result['embedding'])
                    except Exception as inner_e:
                        logger.error(f"Error embedding text: {inner_e}")
                        # 빈 임베딩 추가 (나중에 필터링)
                        embeddings.append([0.0] * 768)

        return np.array(embeddings, dtype=np.float32)

    async def _aembed_texts(self, texts: List[str]) -> np.ndarray:
        """비동기 텍스트 임베딩"""
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(_executor, self._embed_texts, texts)

    def _embed_query(self, query: str) -> np.ndarray:
        """
        쿼리를 임베딩합니다.

        Args:
            query: 검색 쿼리

        Returns:
            np.ndarray: 임베딩 벡터
        """
        from django.conf import settings

        genai = self._get_embedding_model()
        model_name = settings.RAG_CONFIG.get('EMBEDDING_MODEL', 'models/text-embedding-004')

        result = genai.embed_content(
            model=model_name,
            content=query,
            task_type="retrieval_query"
        )
        return np.array(result['embedding'], dtype=np.float32)

    async def _aembed_query(self, query: str) -> np.ndarray:
        """비동기 쿼리 임베딩"""
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(_executor, self._embed_query, query)

    def build_index(self, texts: List[str], metadatas: List[Dict[str, Any]]):
        """
        새로운 인덱스를 구축합니다.

        Args:
            texts: 문서 텍스트 목록
            metadatas: 메타데이터 목록
        """
        import faiss

        if not texts:
            logger.warning("No texts to index")
            return

        self.texts = texts
        self.metadatas = metadatas

        # 임베딩 생성
        logger.info(f"Embedding {len(texts)} documents...")
        self.embeddings = self._embed_texts(texts)

        # FAISS 인덱스 생성
        dimension = self.embeddings.shape[1]

        # L2 거리 기반 인덱스 (Inner Product로 변환하여 코사인 유사도 효과)
        # 정규화된 벡터에서 L2 거리 최소화 = 코사인 유사도 최대화
        faiss.normalize_L2(self.embeddings)
        self.index = faiss.IndexFlatIP(dimension)  # Inner Product
        self.index.add(self.embeddings)

        # 저장
        self.save_index()
        logger.info(f"Built FAISS index with {len(texts)} documents, dimension={dimension}")

    def search(self, query: str, top_k: int = 5) -> List[Tuple[str, Dict[str, Any], float]]:
        """
        동기 검색을 수행합니다.

        Args:
            query: 검색 쿼리
            top_k: 반환할 결과 수

        Returns:
            List[Tuple[str, Dict, float]]: (텍스트, 메타데이터, 점수) 튜플 목록
        """
        import faiss

        if self.index is None or len(self.texts) == 0:
            logger.warning("FAISS index not initialized")
            return []

        # 쿼리 임베딩
        query_embedding = self._embed_query(query)
        query_embedding = query_embedding.reshape(1, -1)
        faiss.normalize_L2(query_embedding)

        # 검색
        scores, indices = self.index.search(query_embedding, min(top_k, len(self.texts)))

        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx >= 0:  # 유효한 인덱스
                results.append((
                    self.texts[idx],
                    self.metadatas[idx],
                    float(score)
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
        return self.index is not None and len(self.texts) > 0

