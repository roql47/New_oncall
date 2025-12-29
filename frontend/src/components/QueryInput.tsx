import { useState, FormEvent, KeyboardEvent } from 'react';
import { Search, Send } from 'lucide-react';

interface QueryInputProps {
  onSubmit: (query: string) => void;
  loading: boolean;
  disabled: boolean;
}

export default function QueryInput({ onSubmit, loading, disabled }: QueryInputProps) {
  const [query, setQuery] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim() && !loading && !disabled) {
      onSubmit(query.trim());
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const exampleQueries = [
    '오늘 당직자가 누구인가요?',
    '2025년 1월 15일 응급의학과 당직은?',
    '홍길동 선생님의 다음 당직일은?',
    '이번 주 내과 당직 일정을 알려주세요',
  ];

  return (
    <div className="card p-6 animate-fade-in">
      <form onSubmit={handleSubmit}>
        <div className="relative">
          <div className="absolute left-4 top-4 text-gray-400">
            <Search className="w-5 h-5" />
          </div>
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="당직표에 대해 질문해보세요..."
            disabled={loading || disabled}
            className="input-field pl-12 pr-14 min-h-[100px] resize-none"
            rows={3}
          />
          <button
            type="submit"
            disabled={!query.trim() || loading || disabled}
            className="absolute right-3 bottom-3 p-2.5 bg-primary-600 hover:bg-primary-700 
                       text-white rounded-lg transition-all duration-200
                       disabled:opacity-50 disabled:cursor-not-allowed
                       shadow-medical hover:shadow-medical-lg"
          >
            <Send className={`w-5 h-5 ${loading ? 'animate-pulse' : ''}`} />
          </button>
        </div>
      </form>

      {/* 예시 질문 */}
      <div className="mt-4">
        <p className="text-sm text-gray-500 mb-2">예시 질문:</p>
        <div className="flex flex-wrap gap-2">
          {exampleQueries.map((example, idx) => (
            <button
              key={idx}
              onClick={() => setQuery(example)}
              disabled={loading || disabled}
              className="px-3 py-1.5 text-sm bg-primary-50 text-primary-700 
                         rounded-full hover:bg-primary-100 transition-colors
                         disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {example}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}





