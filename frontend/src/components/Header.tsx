import { Activity, RefreshCw } from 'lucide-react';
import type { StatusResponse } from '../types';

interface HeaderProps {
  status: StatusResponse | null;
  onReload: () => void;
  reloading: boolean;
}

export default function Header({ status, onReload, reloading }: HeaderProps) {
  return (
    <header className="glass-effect sticky top-0 z-50 border-b border-primary-100">
      <div className="max-w-6xl mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          {/* 로고 및 타이틀 */}
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-primary-500 to-primary-700 rounded-xl flex items-center justify-center shadow-medical">
              <Activity className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gradient">병원 당직표 조회</h1>
              <p className="text-sm text-gray-500">AI 기반 RAG 시스템</p>
            </div>
          </div>

          {/* 상태 표시 및 리로드 버튼 */}
          <div className="flex items-center gap-4">
            {status && (
              <div className="hidden md:flex items-center gap-4 text-sm">
                <StatusBadge
                  label={status.retriever?.type || 'SQL'}
                  active={status.ready}
                />
                <div className="text-gray-500">
                  총 <span className="font-semibold text-primary-600">{status.total_records || 0}</span>건
                </div>
              </div>
            )}

            <button
              onClick={onReload}
              disabled={reloading}
              className="btn-secondary flex items-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${reloading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {reloading ? '갱신 중...' : '데이터 갱신'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

function StatusBadge({ 
  label, 
  active, 
}: { 
  label: string; 
  active: boolean; 
}) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-2 h-2 rounded-full ${active ? 'bg-green-500' : 'bg-red-500'}`} />
      <span className="text-gray-600">{label}</span>
      <span className="text-gray-400">{active ? '연결됨' : '연결 안됨'}</span>
    </div>
  );
}





