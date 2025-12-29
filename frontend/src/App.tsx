import { useState, useEffect, useCallback } from 'react';
import { MessageSquare, Calendar, Settings, Shield, LogOut } from 'lucide-react';
import Header from './components/Header';
import ChatUI from './components/ChatUI';
import DutyCalendar from './components/DutyCalendar';
import SettingsManager from './components/SettingsManager';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useQuery, useStatus, useReloadIndex } from './hooks/useApi';

type TabType = 'query' | 'manage' | 'settings';

function AppContent() {
  const { query, queryStream, loading: queryLoading, resetSession } = useQuery();
  const { fetchStatus, status } = useStatus();
  const { reload, loading: reloadLoading } = useReloadIndex();
  const { isAdmin, login, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<TabType>('query');

  // 초기 데이터 로드
  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // 메시지 전송 핸들러 (기존 방식)
  const handleSendMessage = useCallback(async (message: string) => {
    return await query(message);
  }, [query]);

  // 관리자 인증 핸들러
  const handleAdminAuth = useCallback(async (password: string): Promise<{ success: boolean; message: string }> => {
    return await login(password);
  }, [login]);

  // 스트리밍 메시지 핸들러
  const handleStreamMessage = useCallback(async (
    message: string,
    onChunk: (text: string) => void,
    onComplete?: (processingTime: number) => void
  ) => {
    return await queryStream(message, onChunk, onComplete);
  }, [queryStream]);

  // 새 대화 시작
  const handleNewChat = useCallback(() => {
    resetSession();
  }, [resetSession]);

  const handleReload = useCallback(async () => {
    try {
      await reload();
      await fetchStatus();
      alert('시스템이 준비되었습니다.');
    } catch {
      alert('오류가 발생했습니다.');
    }
  }, [reload, fetchStatus]);

  const isSystemReady = status?.ready ?? false;

  return (
    <div className="min-h-screen">
      <Header
        status={status}
        onReload={handleReload}
        reloading={reloadLoading}
      />

      <main className="max-w-5xl mx-auto px-4 py-8">
        {/* 탭 네비게이션 */}
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('query')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-all duration-200
              ${activeTab === 'query' 
                ? 'bg-primary-600 text-white shadow-medical' 
                : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'}`}
          >
            <MessageSquare className="w-5 h-5" />
            AI 질의
          </button>
          {isAdmin && (
            <>
              <button
                onClick={() => setActiveTab('manage')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-all duration-200
                  ${activeTab === 'manage' 
                    ? 'bg-primary-600 text-white shadow-medical' 
                    : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'}`}
              >
                <Calendar className="w-5 h-5" />
                당직표 관리
              </button>
              <button
                onClick={() => setActiveTab('settings')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-all duration-200
                  ${activeTab === 'settings' 
                    ? 'bg-primary-600 text-white shadow-medical' 
                    : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'}`}
              >
                <Settings className="w-5 h-5" />
                설정
              </button>
            </>
          )}
          
          {/* 관리자 상태 표시 */}
          {isAdmin && (
            <div className="ml-auto flex items-center gap-2">
              <button
                onClick={logout}
                className="flex items-center gap-2 px-4 py-2 text-sm bg-red-50 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
              >
                <Shield className="w-4 h-4" />
                관리자
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* 시스템 준비 안됨 경고 */}
        {status && !isSystemReady && activeTab === 'query' && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 bg-amber-500 rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-white text-sm font-bold">!</span>
              </div>
              <div>
                <h3 className="font-semibold text-amber-800">시스템 초기화 필요</h3>
                <p className="text-amber-700 text-sm mt-1">
                  아직 데이터가 인덱싱되지 않았습니다. 
                  "당직표 관리" 탭에서 당직을 추가하고 "인덱스 갱신" 버튼을 클릭해주세요.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* AI 질의 탭 - 채팅 UI */}
        {activeTab === 'query' && (
          <ChatUI
            onSendMessage={handleSendMessage}
            onStreamMessage={handleStreamMessage}
            loading={queryLoading}
            onNewChat={handleNewChat}
            onAdminAuth={handleAdminAuth}
            isAdmin={isAdmin}
          />
        )}

        {/* 당직표 관리 탭 */}
        {activeTab === 'manage' && (
          <DutyCalendar />
        )}

        {/* 설정 탭 */}
        {activeTab === 'settings' && (
          <SettingsManager />
        )}
      </main>

      {/* 푸터 */}
      <footer className="mt-auto py-6 text-center text-sm text-gray-500">
        <p>Hospital Duty RAG System © 2025</p>
        <p className="mt-1 text-xs">Powered by LangChain + FAISS + BM25 + Google Gemini</p>
      </footer>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
