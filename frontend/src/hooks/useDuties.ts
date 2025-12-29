import { useState, useCallback } from 'react';
import axios from 'axios';
import type { 
  DutyRecord, 
  DutyCreateInput, 
  DutyListResponse,
  DutyCreateResponse,
  DutyDeleteResponse,
} from '../types';

const API_BASE = '/api';

export function useDuties() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duties, setDuties] = useState<DutyRecord[]>([]);

  const fetchDuties = useCallback(async (filters?: {
    date_from?: string;
    date_to?: string;
    department?: string;
    employee?: string;
  }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get<DutyListResponse>(`${API_BASE}/duties`, {
        params: filters,
      });
      setDuties(res.data.duties);
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직표 조회 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const createDuty = useCallback(async (duty: DutyCreateInput) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post<DutyCreateResponse>(`${API_BASE}/duties`, duty);
      // 목록에 새 당직 추가
      if (res.data.duty) {
        setDuties(prev => [res.data.duty, ...prev]);
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직 추가 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const updateDuty = useCallback(async (id: number, duty: DutyCreateInput) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.put<DutyCreateResponse>(`${API_BASE}/duties/${id}`, duty);
      // 목록 업데이트
      if (res.data.duty) {
        setDuties(prev => prev.map(d => d.id === id ? res.data.duty : d));
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직 수정 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteDuty = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.delete<DutyDeleteResponse>(`${API_BASE}/duties/${id}`);
      // 목록에서 삭제
      setDuties(prev => prev.filter(d => d.id !== id));
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직 삭제 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const bulkCreate = useCallback(async (dutiesData: DutyCreateInput[]) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post(`${API_BASE}/duties/bulk`, { duties: dutiesData });
      // 목록 새로고침
      await fetchDuties();
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직 일괄 추가 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [fetchDuties]);

  const [indexLoading, setIndexLoading] = useState(false);

  const reloadIndex = useCallback(async () => {
    setIndexLoading(true);
    setError(null);

    try {
      const res = await axios.post(`${API_BASE}/reload_index`);
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '인덱스 갱신 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setIndexLoading(false);
    }
  }, []);

  const bulkDelete = useCallback(async (ids: number[]) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post(`${API_BASE}/duties/bulk_delete`, { ids });
      setDuties(prev => prev.filter(d => !ids.includes(d.id)));
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직 일괄 삭제 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    duties,
    loading,
    error,
    fetchDuties,
    createDuty,
    updateDuty,
    deleteDuty,
    bulkCreate,
    bulkDelete,
    reloadIndex,
    indexLoading,
  };
}
