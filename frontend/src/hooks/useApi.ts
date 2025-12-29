import { useState, useCallback, useRef, useEffect } from 'react';
import axios from 'axios';
import type { 
  QueryResponse, 
  StatusResponse, 
  ReloadResponse, 
  HistoryResponse 
} from '../types';

const API_BASE = '/api';

// 세션 ID 생성 (브라우저 세션 동안 유지)
function getSessionId(): string {
  let sessionId = sessionStorage.getItem('rag_session_id');
  if (!sessionId) {
    sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    sessionStorage.setItem('rag_session_id', sessionId);
  }
  return sessionId;
}

export function useQuery() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const sessionIdRef = useRef<string>(getSessionId());

  const query = useCallback(async (queryText: string) => {
    setLoading(true);
    setError(null);

    try {
      const now = new Date();
      const currentTime = now.toLocaleString('ko-KR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'long',
        hour12: false,
      });
      
      const res = await axios.post<QueryResponse>(`${API_BASE}/query`, {
        query: queryText,
        session_id: sessionIdRef.current,
        current_time: currentTime,
        current_date: now.toISOString().split('T')[0],
      });
      setResponse(res.data);
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.answer || err.message
        : '알 수 없는 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  // 스트리밍 쿼리
  const queryStream = useCallback(async (
    queryText: string,
    onChunk: (text: string) => void,
    onComplete?: (processingTime: number) => void
  ) => {
    setLoading(true);
    setError(null);

    try {
      const now = new Date();
      const currentTime = now.toLocaleString('ko-KR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'long',
        hour12: false,
      });

      const response = await fetch(`${API_BASE}/query/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: queryText,
          session_id: sessionIdRef.current,
          current_time: currentTime,
          current_date: now.toISOString().split('T')[0],
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('Response body is not readable');
      }

      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const text = decoder.decode(value, { stream: true });
        const lines = text.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.chunk) {
                fullText += data.chunk;
                onChunk(data.chunk);
              }
              if (data.done && onComplete) {
                onComplete(data.processing_time || 0);
              }
              if (data.error) {
                setError(data.error);
              }
            } catch {
              // JSON 파싱 실패 무시
            }
          }
        }
      }

      return fullText;
    } catch (err) {
      const message = err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  // 세션 초기화 함수
  const resetSession = useCallback(() => {
    const newSessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    sessionStorage.setItem('rag_session_id', newSessionId);
    sessionIdRef.current = newSessionId;
  }, []);

  return { query, queryStream, loading, error, response, resetSession };
}

export function useStatus() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusResponse | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get<StatusResponse>(`${API_BASE}/status`);
      setStatus(res.data);
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '상태 조회 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { fetchStatus, loading, error, status };
}

export function useReloadIndex() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post<ReloadResponse>(`${API_BASE}/reload_index`);
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.message || err.message
        : '인덱스 재로드 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { reload, loading, error };
}

export function useHistory() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryResponse | null>(null);

  const fetchHistory = useCallback(async (limit = 20) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get<HistoryResponse>(`${API_BASE}/history`, {
        params: { limit },
      });
      setHistory(res.data);
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '기록 조회 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { fetchHistory, loading, error, history };
}




