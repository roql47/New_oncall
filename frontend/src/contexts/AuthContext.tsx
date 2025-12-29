import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import axios from 'axios';

const API_BASE = '/api';

// 간단한 해시 함수 (SHA-256)
async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password + '_oncall_salt_2025');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

interface AuthContextType {
  isAdmin: boolean;
  token: string | null;
  login: (password: string) => Promise<{ success: boolean; message: string }>;
  logout: () => void;
  verifyToken: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | null>(null);

// axios 인터셉터 설정 - 토큰을 자동으로 헤더에 추가
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// 401 응답 처리
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // 토큰 만료 또는 인증 실패
      localStorage.removeItem('admin_token');
      window.dispatchEvent(new CustomEvent('auth:logout'));
    }
    return Promise.reject(error);
  }
);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  // 초기 로드 시 토큰 검증
  useEffect(() => {
    const storedToken = localStorage.getItem('admin_token');
    if (storedToken) {
      setToken(storedToken);
      verifyToken().then((valid) => {
        setIsAdmin(valid);
        if (!valid) {
          localStorage.removeItem('admin_token');
          setToken(null);
        }
      });
    }

    // 로그아웃 이벤트 리스너
    const handleLogout = () => {
      setIsAdmin(false);
      setToken(null);
    };
    window.addEventListener('auth:logout', handleLogout);
    return () => window.removeEventListener('auth:logout', handleLogout);
  }, []);

  const login = useCallback(async (password: string): Promise<{ success: boolean; message: string }> => {
    try {
      // 비밀번호를 해시해서 전송 (개발자 도구에서 원본 비밀번호 노출 방지)
      const hashedPassword = await hashPassword(password);
      const res = await axios.post(`${API_BASE}/auth/login`, { password: hashedPassword });
      
      if (res.data.success) {
        const newToken = res.data.token;
        localStorage.setItem('admin_token', newToken);
        setToken(newToken);
        setIsAdmin(true);
        return { success: true, message: res.data.message || '관리자 권한이 부여되었습니다.' };
      } else {
        return { success: false, message: res.data.error || '인증에 실패했습니다.' };
      }
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.data?.error) {
        return { success: false, message: error.response.data.error };
      }
      return { success: false, message: '인증 중 오류가 발생했습니다.' };
    }
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('admin_token');
    setToken(null);
    setIsAdmin(false);
  }, []);

  const verifyToken = useCallback(async (): Promise<boolean> => {
    try {
      const storedToken = localStorage.getItem('admin_token');
      if (!storedToken) return false;

      const res = await axios.get(`${API_BASE}/auth/verify`, {
        headers: { Authorization: `Bearer ${storedToken}` }
      });
      return res.data.valid === true;
    } catch {
      return false;
    }
  }, []);

  return (
    <AuthContext.Provider value={{ isAdmin, token, login, logout, verifyToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

