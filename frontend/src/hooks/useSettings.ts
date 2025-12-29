import { useState, useCallback } from 'react';
import axios from 'axios';

const API_BASE = '/api';

export interface Department {
  id: number;
  name: string;
  phone?: string;
}

export interface TimeSlot {
  id: number;
  name: string;
  department?: string;
  start_time: string;
  end_time: string;
  is_overnight?: boolean;
}

export interface Doctor {
  id: number;
  name: string;
  department?: string;
  phone?: string;
}

export interface PAMapping {
  id: number;
  date?: string | null;
  department: string;
  slot_name: string;
  professor_name: string;
  staff_name: string;
  phone?: string;
  created_at?: string;
  updated_at?: string;
}

export function useDepartments() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);

  const fetchDepartments = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get(`${API_BASE}/departments`);
      setDepartments(res.data.departments);
      return res.data.departments;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '진료과 조회 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const createDepartment = useCallback(async (data: { name: string; phone?: string }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post(`${API_BASE}/departments`, data);
      if (res.data.department) {
        setDepartments(prev => [...prev, res.data.department]);
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '진료과 추가 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const updateDepartment = useCallback(async (id: number, data: { name?: string; phone?: string }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.put(`${API_BASE}/departments/${id}`, data);
      if (res.data.department) {
        setDepartments(prev => prev.map(d => d.id === id ? res.data.department : d));
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '진료과 수정 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteDepartment = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.delete(`${API_BASE}/departments/${id}`);
      setDepartments(prev => prev.filter(d => d.id !== id));
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '진료과 삭제 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    departments,
    loading,
    error,
    fetchDepartments,
    createDepartment,
    updateDepartment,
    deleteDepartment,
  };
}

export function useTimeSlots() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timeSlots, setTimeSlots] = useState<TimeSlot[]>([]);

  const fetchTimeSlots = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get(`${API_BASE}/timeslots`);
      setTimeSlots(res.data.timeslots);
      return res.data.timeslots;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '시간대 조회 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const createTimeSlot = useCallback(async (data: { department?: string; start_time: string; end_time: string }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post(`${API_BASE}/timeslots`, data);
      if (res.data.timeslot) {
        setTimeSlots(prev => [...prev, res.data.timeslot]);
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '시간대 추가 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const updateTimeSlot = useCallback(async (id: number, data: { department?: string; start_time?: string; end_time?: string }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.put(`${API_BASE}/timeslots/${id}`, data);
      if (res.data.timeslot) {
        setTimeSlots(prev => prev.map(t => t.id === id ? res.data.timeslot : t));
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '시간대 수정 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteTimeSlot = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.delete(`${API_BASE}/timeslots/${id}`);
      setTimeSlots(prev => prev.filter(t => t.id !== id));
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '시간대 삭제 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    timeSlots,
    loading,
    error,
    fetchTimeSlots,
    createTimeSlot,
    updateTimeSlot,
    deleteTimeSlot,
  };
}

export function useDoctors() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);

  const fetchDoctors = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get(`${API_BASE}/doctors`);
      setDoctors(res.data.doctors);
      return res.data.doctors;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직의사 조회 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const createDoctor = useCallback(async (data: { 
    name: string; 
    department?: string;
    phone?: string;
  }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post(`${API_BASE}/doctors`, data);
      if (res.data.doctor) {
        setDoctors(prev => [...prev, res.data.doctor]);
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직의사 추가 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const updateDoctor = useCallback(async (id: number, data: { 
    name?: string; 
    department?: string;
    phone?: string;
  }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.put(`${API_BASE}/doctors/${id}`, data);
      if (res.data.doctor) {
        setDoctors(prev => prev.map(d => d.id === id ? res.data.doctor : d));
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직의사 수정 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteDoctor = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.delete(`${API_BASE}/doctors/${id}`);
      setDoctors(prev => prev.filter(d => d.id !== id));
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : '당직의사 삭제 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    doctors,
    loading,
    error,
    fetchDoctors,
    createDoctor,
    updateDoctor,
    deleteDoctor,
  };
}

export function usePAMappings() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mappings, setMappings] = useState<PAMapping[]>([]);

  const fetchMappings = useCallback(async (filters?: { department?: string; slot_name?: string; professor_name?: string }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get(`${API_BASE}/pa-mappings`, { params: filters });
      setMappings(res.data.mappings);
      return res.data.mappings;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : 'PA 매핑 조회 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const createMapping = useCallback(async (data: { 
    department?: string;
    slot_name: string;
    professor_name: string;
    staff_name: string;
    phone?: string;
  }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post(`${API_BASE}/pa-mappings`, data);
      if (res.data.mapping) {
        setMappings(prev => [...prev, res.data.mapping]);
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : 'PA 매핑 추가 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const updateMapping = useCallback(async (id: number, data: { 
    department?: string;
    slot_name?: string;
    professor_name?: string;
    staff_name?: string;
    phone?: string;
  }) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.put(`${API_BASE}/pa-mappings/${id}`, data);
      if (res.data.mapping) {
        setMappings(prev => prev.map(m => m.id === id ? res.data.mapping : m));
      }
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : 'PA 매핑 수정 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteMapping = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);

    try {
      const res = await axios.delete(`${API_BASE}/pa-mappings/${id}`);
      setMappings(prev => prev.filter(m => m.id !== id));
      return res.data;
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.error || err.message
        : 'PA 매핑 삭제 중 오류가 발생했습니다.';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    mappings,
    loading,
    error,
    fetchMappings,
    createMapping,
    updateMapping,
    deleteMapping,
  };
}
