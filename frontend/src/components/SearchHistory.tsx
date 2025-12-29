import { useState } from 'react';
import { History, ChevronDown, ChevronUp, Clock, MessageSquare } from 'lucide-react';
import { format } from 'date-fns';
import type { HistoryItem } from '../types';

interface SearchHistoryProps {
  history: HistoryItem[];
  onSelect: (query: string) => void;
}

export default function SearchHistory({ history, onSelect }: SearchHistoryProps) {
  const [expanded, setExpanded] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Set<number>>(new Set());

  if (history.length === 0) {
    return null;
  }

  const displayHistory = expanded ? history : history.slice(0, 5);

  const toggleItem = (id: number) => {
    const newExpanded = new Set(expandedItems);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedItems(newExpanded);
  };

  return (
    <div className="card p-6 animate-fade-in">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-gray-700 flex items-center gap-2">
          <History className="w-5 h-5 text-primary-600" />
          최근 검색 기록
        </h3>
        {history.length > 5 && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-sm text-primary-600 hover:text-primary-700 flex items-center gap-1"
          >
            {expanded ? (
              <>
                접기 <ChevronUp className="w-4 h-4" />
              </>
            ) : (
              <>
                더보기 ({history.length - 5}개) <ChevronDown className="w-4 h-4" />
              </>
            )}
          </button>
        )}
      </div>

      <div className="space-y-2">
        {displayHistory.map((item) => (
          <div
            key={item.id}
            className="group border border-gray-100 rounded-xl hover:border-primary-200 
                       transition-all duration-200 overflow-hidden"
          >
            <button
              onClick={() => toggleItem(item.id)}
              className="w-full px-4 py-3 flex items-center justify-between text-left
                         hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <MessageSquare className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <span className="text-gray-700 truncate">{item.query}</span>
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <span className="text-xs text-gray-400 hidden sm:block">
                  {format(new Date(item.created_at), 'MM/dd HH:mm')}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-gray-400 transition-transform duration-200
                             ${expandedItems.has(item.id) ? 'rotate-180' : ''}`}
                />
              </div>
            </button>

            {expandedItems.has(item.id) && (
              <div className="px-4 pb-3 pt-0 animate-fade-in">
                <div className="bg-gray-50 rounded-lg p-3 text-sm">
                  <p className="text-gray-600 line-clamp-3">{item.response}</p>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-200">
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {item.processing_time.toFixed(2)}초
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect(item.query);
                      }}
                      className="text-xs text-primary-600 hover:text-primary-700 font-medium"
                    >
                      다시 검색
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

