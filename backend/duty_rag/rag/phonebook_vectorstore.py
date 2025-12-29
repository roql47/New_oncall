"""
전화번호부 하이브리드 검색 모듈
FAISS (의미적 유사도) + BM25 (키워드 매칭) 결합
"""
import json
import logging
import os
import pickle
import re
import threading
from typing import List, Dict, Any, Optional

import numpy as np
from rank_bm25 import BM25Okapi

logger = logging.getLogger(__name__)

# 싱글톤 인스턴스
_vectorstore_instance = None
_vectorstore_lock = threading.Lock()


def get_phonebook_vectorstore():
    """싱글톤 인스턴스 반환"""
    global _vectorstore_instance
    if _vectorstore_instance is None:
        with _vectorstore_lock:
            if _vectorstore_instance is None:
                _vectorstore_instance = PhonebookVectorStore()
                logger.info("Created new PhonebookVectorStore instance")
    return _vectorstore_instance


def reload_phonebook_vectorstore():
    """벡터 스토어 리로드"""
    global _vectorstore_instance
    with _vectorstore_lock:
        _vectorstore_instance = PhonebookVectorStore()
        logger.info("Reloaded PhonebookVectorStore instance")


class PhonebookVectorStore:
    """
    전화번호부 하이브리드 검색
    
    - FAISS: 의미적 유사도 검색 (임베딩 기반)
    - BM25: 키워드 매칭 검색 (토큰 기반)
    - 두 결과를 결합하여 더 정확한 검색
    """
    
    def __init__(self):
        """초기화"""
        from django.conf import settings
        
        self.api_key = settings.GOOGLE_API_KEY
        self.embedding_model = 'text-embedding-004'
        
        # 인덱스 저장 경로
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        self.index_dir = os.path.join(base_dir, 'data', 'phonebook_index')
        self.index_path = os.path.join(self.index_dir, 'faiss.index')
        self.metadata_path = os.path.join(self.index_dir, 'metadata.pkl')
        self.bm25_path = os.path.join(self.index_dir, 'bm25.pkl')
        
        # FAISS 인덱스 및 메타데이터
        self.index = None
        self.documents: List[Dict[str, Any]] = []
        self.is_ready = False
        
        # BM25 인덱스
        self.bm25 = None
        self.tokenized_corpus: List[List[str]] = []
        
        # 인덱스 로드 시도
        self._load_index()
    
    def _tokenize(self, text: str) -> List[str]:
        """한국어 텍스트 토큰화 (n-gram 포함)"""
        # 특수문자 제거, 공백으로 분리, 소문자 변환
        text = re.sub(r'[^\w\s가-힣]', ' ', text)
        words = text.lower().split()
        
        tokens = []
        for word in words:
            if not word:
                continue
            tokens.append(word)
            
            # 한글 단어는 2-gram, 3-gram 추가 (부분 매칭 지원)
            if re.search(r'[가-힣]', word) and len(word) >= 2:
                # 2-gram
                for i in range(len(word) - 1):
                    tokens.append(word[i:i+2])
                # 3-gram (단어가 3자 이상일 때)
                if len(word) >= 3:
                    for i in range(len(word) - 2):
                        tokens.append(word[i:i+3])
        
        return tokens
    
    def _get_embedding(self, text: str) -> Optional[np.ndarray]:
        """Google 임베딩 API로 텍스트 임베딩 생성"""
        import google.generativeai as genai
        
        try:
            genai.configure(api_key=self.api_key, transport='rest')
            
            result = genai.embed_content(
                model=f'models/{self.embedding_model}',
                content=text,
                task_type='retrieval_query'
            )
            
            return np.array(result['embedding'], dtype=np.float32)
            
        except Exception as e:
            logger.error(f"Embedding error: {e}")
            return None
    
    def _get_embeddings_batch(self, texts: List[str], task_type: str = 'retrieval_document') -> List[np.ndarray]:
        """배치로 임베딩 생성"""
        import google.generativeai as genai
        
        embeddings = []
        genai.configure(api_key=self.api_key, transport='rest')
        
        # Google API는 배치 크기 제한이 있으므로 청크로 나눔
        batch_size = 100
        
        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            
            try:
                result = genai.embed_content(
                    model=f'models/{self.embedding_model}',
                    content=batch,
                    task_type=task_type
                )
                
                for emb in result['embedding']:
                    embeddings.append(np.array(emb, dtype=np.float32))
                    
            except Exception as e:
                logger.error(f"Batch embedding error at {i}: {e}")
                # 실패한 배치는 개별 처리
                for text in batch:
                    emb = self._get_embedding(text)
                    if emb is not None:
                        embeddings.append(emb)
                    else:
                        # 실패 시 빈 벡터
                        embeddings.append(np.zeros(768, dtype=np.float32))
        
        return embeddings
    
    def build_index(self, jsonl_path: str) -> bool:
        """JSONL 파일에서 FAISS + BM25 인덱스 빌드"""
        import faiss
        
        logger.info(f"Building index from {jsonl_path}")
        
        # JSONL 파일 로드
        documents = []
        texts = []
        
        with open(jsonl_path, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                
                try:
                    data = json.loads(line)
                    text = data.get('text', '')
                    metadata = data.get('metadata', {})
                    
                    if text:
                        documents.append({
                            'text': text,
                            'metadata': metadata
                        })
                        texts.append(text)
                        
                except json.JSONDecodeError:
                    continue
        
        if not texts:
            logger.error("No documents to index")
            return False
        
        logger.info(f"Loaded {len(texts)} documents")
        
        # 1. BM25 인덱스 생성 (빠름)
        logger.info("Building BM25 index...")
        tokenized_corpus = [self._tokenize(text) for text in texts]
        bm25 = BM25Okapi(tokenized_corpus)
        
        # 2. FAISS 임베딩 생성 (느림)
        logger.info("Generating embeddings for FAISS...")
        embeddings = self._get_embeddings_batch(texts)
        
        if len(embeddings) != len(texts):
            logger.error(f"Embedding count mismatch: {len(embeddings)} vs {len(texts)}")
            return False
        
        # FAISS 인덱스 생성
        dimension = len(embeddings[0])
        index = faiss.IndexFlatIP(dimension)
        
        # 정규화
        embeddings_array = np.array(embeddings)
        faiss.normalize_L2(embeddings_array)
        
        # 인덱스에 추가
        index.add(embeddings_array)
        
        logger.info(f"Created FAISS index with {index.ntotal} vectors")
        
        # 저장
        os.makedirs(self.index_dir, exist_ok=True)
        
        faiss.write_index(index, self.index_path)
        
        with open(self.metadata_path, 'wb') as f:
            pickle.dump(documents, f)
        
        with open(self.bm25_path, 'wb') as f:
            pickle.dump({'bm25': bm25, 'tokenized_corpus': tokenized_corpus}, f)
        
        # 현재 인스턴스 업데이트
        self.index = index
        self.documents = documents
        self.bm25 = bm25
        self.tokenized_corpus = tokenized_corpus
        self.is_ready = True
        
        logger.info(f"Index saved to {self.index_dir}")
        return True
    
    def _load_index(self) -> bool:
        """저장된 인덱스 로드 (FAISS + BM25)"""
        import faiss
        
        if not os.path.exists(self.index_path) or not os.path.exists(self.metadata_path):
            logger.warning("Index files not found")
            return False
        
        try:
            # FAISS 인덱스 로드
            self.index = faiss.read_index(self.index_path)
            
            with open(self.metadata_path, 'rb') as f:
                self.documents = pickle.load(f)
            
            # BM25 인덱스 로드
            if os.path.exists(self.bm25_path):
                with open(self.bm25_path, 'rb') as f:
                    bm25_data = pickle.load(f)
                    self.bm25 = bm25_data['bm25']
                    self.tokenized_corpus = bm25_data['tokenized_corpus']
                logger.info(f"Loaded BM25 index with {len(self.tokenized_corpus)} documents")
            else:
                # BM25가 없으면 다시 생성
                logger.info("BM25 index not found, rebuilding...")
                texts = [doc['text'] for doc in self.documents]
                self.tokenized_corpus = [self._tokenize(text) for text in texts]
                self.bm25 = BM25Okapi(self.tokenized_corpus)
                
                # 저장
                with open(self.bm25_path, 'wb') as f:
                    pickle.dump({'bm25': self.bm25, 'tokenized_corpus': self.tokenized_corpus}, f)
            
            self.is_ready = True
            logger.info(f"Loaded index with {self.index.ntotal} vectors")
            return True
            
        except Exception as e:
            logger.error(f"Failed to load index: {e}")
            return False
    
    def search(self, query: str, top_k: int = 5) -> List[Dict[str, Any]]:
        """
        하이브리드 검색 (FAISS + BM25)
        
        Args:
            query: 검색 쿼리
            top_k: 반환할 결과 수
            
        Returns:
            검색 결과 리스트 (text, metadata, score)
        """
        if not self.is_ready:
            logger.warning("Index not ready")
            return []
        
        # 1. BM25 키워드 검색 (빠름)
        bm25_results = self._search_bm25(query, top_k=top_k * 2)
        
        # 2. FAISS 벡터 검색 (느림, BM25 결과 없을 때만 사용하거나 항상 사용)
        faiss_results = self._search_faiss(query, top_k=top_k * 2)
        
        # 3. 결과 병합 (RRF - Reciprocal Rank Fusion)
        combined = self._merge_results(bm25_results, faiss_results, top_k)
        
        logger.info(f"Hybrid search: BM25={len(bm25_results)}, FAISS={len(faiss_results)}, combined={len(combined)}")
        
        return combined
    
    def _search_bm25(self, query: str, top_k: int = 10) -> List[Dict[str, Any]]:
        """BM25 키워드 검색"""
        if self.bm25 is None:
            return []
        
        query_tokens = self._tokenize(query)
        if not query_tokens:
            return []
        
        # BM25 점수 계산
        scores = self.bm25.get_scores(query_tokens)
        
        # 상위 k개 인덱스
        top_indices = np.argsort(scores)[::-1][:top_k]
        
        results = []
        for rank, idx in enumerate(top_indices):
            if scores[idx] <= 0:
                continue
            
            doc = self.documents[idx]
            results.append({
                'text': doc['text'],
                'metadata': doc['metadata'],
                'score': float(scores[idx]),
                'bm25_score': float(scores[idx]),
                'rank': rank + 1,
                'source': 'bm25'
            })
        
        return results
    
    def _search_faiss(self, query: str, top_k: int = 10) -> List[Dict[str, Any]]:
        """FAISS 벡터 검색"""
        import faiss
        
        if self.index is None:
            return []
        
        # 쿼리 임베딩
        query_embedding = self._get_embedding(query)
        if query_embedding is None:
            return []
        
        # 정규화
        query_embedding = query_embedding.reshape(1, -1)
        faiss.normalize_L2(query_embedding)
        
        # 검색
        scores, indices = self.index.search(query_embedding, top_k)
        
        results = []
        for rank, (score, idx) in enumerate(zip(scores[0], indices[0])):
            if idx < 0 or idx >= len(self.documents):
                continue
            
            doc = self.documents[idx]
            results.append({
                'text': doc['text'],
                'metadata': doc['metadata'],
                'score': float(score),
                'faiss_score': float(score),
                'rank': rank + 1,
                'source': 'faiss'
            })
        
        return results
    
    def _merge_results(
        self, 
        bm25_results: List[Dict], 
        faiss_results: List[Dict], 
        top_k: int = 5,
        bm25_weight: float = 0.6,  # BM25에 더 높은 가중치 (키워드 매칭 중시)
        faiss_weight: float = 0.4
    ) -> List[Dict[str, Any]]:
        """
        RRF (Reciprocal Rank Fusion)로 결과 병합
        """
        k = 60  # RRF 상수
        
        # 문서별 점수 계산
        doc_scores: Dict[str, float] = {}
        doc_data: Dict[str, Dict] = {}
        
        # BM25 결과 처리
        for result in bm25_results:
            text = result['text']
            rrf_score = bm25_weight * (1.0 / (k + result['rank']))
            
            if text in doc_scores:
                doc_scores[text] += rrf_score
            else:
                doc_scores[text] = rrf_score
                doc_data[text] = result
        
        # FAISS 결과 처리
        for result in faiss_results:
            text = result['text']
            rrf_score = faiss_weight * (1.0 / (k + result['rank']))
            
            if text in doc_scores:
                doc_scores[text] += rrf_score
                # FAISS 점수 추가
                doc_data[text]['faiss_score'] = result.get('faiss_score', 0)
            else:
                doc_scores[text] = rrf_score
                doc_data[text] = result
        
        # 점수순 정렬
        sorted_docs = sorted(doc_scores.items(), key=lambda x: x[1], reverse=True)[:top_k]
        
        results = []
        for rank, (text, score) in enumerate(sorted_docs):
            result = doc_data[text].copy()
            result['score'] = score
            result['rank'] = rank + 1
            result['source'] = 'hybrid'
            results.append(result)
        
        return results
    
    def get_status(self) -> Dict[str, Any]:
        """상태 정보"""
        return {
            'is_ready': self.is_ready,
            'total_documents': len(self.documents),
            'faiss_index_size': self.index.ntotal if self.index else 0,
            'bm25_ready': self.bm25 is not None,
            'embedding_model': self.embedding_model,
            'search_type': 'hybrid (FAISS + BM25)',
        }

