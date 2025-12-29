import { useState, useRef, useEffect, FormEvent, KeyboardEvent } from 'react';
import { Send, RotateCcw, User, Bot, Clock, Shield, CheckCircle, XCircle } from 'lucide-react';
import { mdToText } from '../utils/mdToText';

interface ChatMessage {
  id: string;
  type: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  processing_time?: number;
  sources?: any[];
  isStreaming?: boolean;
  isSuccess?: boolean;
}

interface ChatUIProps {
  onSendMessage: (message: string) => Promise<any>;
  onStreamMessage?: (
    message: string,
    onChunk: (text: string) => void,
    onComplete?: (processingTime: number) => void
  ) => Promise<string>;
  loading: boolean;
  onNewChat: () => void;
  onAdminAuth?: (password: string) => Promise<{ success: boolean; message: string }>;
  isAdmin?: boolean;
}

export default function ChatUI({ onSendMessage, onStreamMessage, loading, onNewChat, onAdminAuth, isAdmin }: ChatUIProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streamingContent, setStreamingContent] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // 스크롤 자동 이동
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // 메시지 전송
  const handleSend = async (e?: FormEvent) => {
    e?.preventDefault();
    
    if (!input.trim() || loading || isStreaming || isAuthenticating) return;
    
    const queryText = input.trim();
    
    // 관리자 인증 명령어 감지: /admin 비밀번호 형식
    if (onAdminAuth && queryText.startsWith('/admin ')) {
      const password = queryText.slice(7).trim(); // '/admin ' 제거
      
      if (password.length > 0) {
        setIsAuthenticating(true);
        setInput('');
        
        // 사용자 메시지 표시 (비밀번호 마스킹)
        const userMessage: ChatMessage = {
          id: `user-${Date.now()}`,
          type: 'user',
          content: '/admin ●●●●●●●●', // 비밀번호 마스킹
          timestamp: new Date(),
        };
        setMessages(prev => [...prev, userMessage]);
        
        try {
          const result = await onAdminAuth(password);
          
          const systemMessage: ChatMessage = {
            id: `system-${Date.now()}`,
            type: 'system',
            content: result.message,
            timestamp: new Date(),
            isSuccess: result.success,
          };
          setMessages(prev => [...prev, systemMessage]);
        } catch {
          const errorMessage: ChatMessage = {
            id: `system-${Date.now()}`,
            type: 'system',
            content: '인증 중 오류가 발생했습니다.',
            timestamp: new Date(),
            isSuccess: false,
          };
          setMessages(prev => [...prev, errorMessage]);
        } finally {
          setIsAuthenticating(false);
        }
        return;
      }
    }
    
    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      type: 'user',
      content: queryText,
      timestamp: new Date(),
    };
    
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    
    // 스트리밍 모드 사용 (onStreamMessage가 있으면)
    if (onStreamMessage) {
      setIsStreaming(true);
      setStreamingContent('');
      
      try {
        let processingTime = 0;
        
        // onStreamMessage는 전체 텍스트를 반환
        const fullText = await onStreamMessage(
          queryText,
          (chunk) => {
            setStreamingContent(prev => prev + chunk);
          },
          (time) => {
            processingTime = time;
          }
        );
        
        // 스트리밍 완료 후 메시지 저장 (반환된 fullText 사용)
        setMessages(prev => [...prev, {
          id: `assistant-${Date.now()}`,
          type: 'assistant',
          content: fullText || '응답을 받지 못했습니다.',
          timestamp: new Date(),
          processing_time: processingTime,
        }]);
        
      } catch (error) {
        setMessages(prev => [...prev, {
          id: `error-${Date.now()}`,
          type: 'assistant',
          content: '오류가 발생했습니다. 다시 시도해주세요.',
          timestamp: new Date(),
        }]);
      } finally {
        setIsStreaming(false);
        setStreamingContent('');
      }
    } else {
      // 기존 방식 (non-streaming)
      try {
        const response = await onSendMessage(queryText);
        
        const assistantMessage: ChatMessage = {
          id: `assistant-${Date.now()}`,
          type: 'assistant',
          content: response?.answer || '응답을 받지 못했습니다.',
          timestamp: new Date(),
          processing_time: response?.processing_time,
          sources: response?.sources,
        };
        
        setMessages(prev => [...prev, assistantMessage]);
      } catch (error) {
        const errorMessage: ChatMessage = {
          id: `error-${Date.now()}`,
          type: 'assistant',
          content: '오류가 발생했습니다. 다시 시도해주세요.',
          timestamp: new Date(),
        };
        setMessages(prev => [...prev, errorMessage]);
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // 새 대화 시작
  const handleNewChat = () => {
    setMessages([]);
    onNewChat();
  };

  return (
    <div className="flex flex-col h-[calc(100vh-280px)] min-h-[500px]">
      {/* 헤더 */}
      <div className="flex items-center justify-between p-4 border-b border-gray-200 bg-white rounded-t-2xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-primary-500 to-primary-600 rounded-full flex items-center justify-center">
            <Bot className="w-6 h-6 text-white" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-800">당직표 AI 어시스턴트</h2>
            <p className="text-xs text-gray-500">당직 일정에 대해 물어보세요</p>
          </div>
        </div>
        <button
          onClick={handleNewChat}
          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          새 대화
        </button>
      </div>

      {/* 메시지 목록 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 bg-primary-100 rounded-full flex items-center justify-center mb-4">
              <Bot className="w-8 h-8 text-primary-600" />
            </div>
            <h3 className="text-lg font-medium text-gray-700 mb-2">
              무엇이든 물어보세요!
            </h3>
            <p className="text-gray-500 text-sm max-w-sm">
              "오늘 순환기내과 당직 누구야?", "다음주 월요일 당직 알려줘" 등
              당직표에 관한 질문을 자유롭게 해보세요.
            </p>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex gap-3 ${message.type === 'user' ? 'flex-row-reverse' : ''}`}
          >
            {/* 아바타 */}
            <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center
              ${message.type === 'user' 
                ? 'bg-primary-600' 
                : message.type === 'system'
                  ? message.isSuccess 
                    ? 'bg-gradient-to-br from-green-500 to-emerald-600'
                    : 'bg-gradient-to-br from-red-500 to-rose-600'
                  : 'bg-gradient-to-br from-emerald-500 to-teal-600'}`}
            >
              {message.type === 'user' 
                ? <User className="w-4 h-4 text-white" />
                : message.type === 'system'
                  ? message.isSuccess
                    ? <CheckCircle className="w-4 h-4 text-white" />
                    : <XCircle className="w-4 h-4 text-white" />
                  : <Bot className="w-4 h-4 text-white" />
              }
            </div>

            {/* 메시지 내용 */}
            <div className={`flex flex-col max-w-[75%] ${message.type === 'user' ? 'items-end' : ''}`}>
              <div className={`px-4 py-3 rounded-2xl ${
                message.type === 'user'
                  ? 'bg-primary-600 text-white rounded-tr-sm'
                  : message.type === 'system'
                    ? message.isSuccess
                      ? 'bg-green-50 text-green-800 rounded-tl-sm shadow-sm border border-green-200'
                      : 'bg-red-50 text-red-800 rounded-tl-sm shadow-sm border border-red-200'
                    : 'bg-white text-gray-800 rounded-tl-sm shadow-sm border border-gray-100'
              }`}>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {message.type === 'system' && (
                    <span className="flex items-center gap-2">
                      <Shield className="w-4 h-4" />
                      {message.content}
                    </span>
                  )}
                  {message.type === 'assistant' && mdToText(message.content)}
                  {message.type === 'user' && message.content}
                </p>
              </div>
              
              {/* 메타 정보 */}
              <div className={`flex items-center gap-2 mt-1 text-xs text-gray-400
                ${message.type === 'user' ? 'flex-row-reverse' : ''}`}
              >
                <span>
                  {message.timestamp.toLocaleTimeString('ko-KR', { 
                    hour: '2-digit', 
                    minute: '2-digit' 
                  })}
                </span>
                {message.processing_time && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {message.processing_time.toFixed(1)}초
                  </span>
                )}
              </div>

              {/* 소스 정보 (접이식) */}
              {message.sources && message.sources.length > 0 && (
                <details className="mt-2 w-full">
                  <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-700">
                    참조된 당직 정보 ({message.sources.length}건)
                  </summary>
                  <div className="mt-2 space-y-1">
                    {message.sources.slice(0, 5).map((source, idx) => (
                      <div key={idx} className="text-xs bg-gray-100 rounded-lg p-2 text-gray-600">
                        {source.metadata?.date} {source.metadata?.department} - {source.metadata?.employee}
                        {source.metadata?.phone && ` (${source.metadata.phone})`}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </div>
        ))}

        {/* 스트리밍 응답 표시 */}
        {isStreaming && streamingContent && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
              <Bot className="w-4 h-4 text-white" />
            </div>
            <div className="flex flex-col max-w-[75%]">
              <div className="bg-white rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm border border-gray-100">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">
                  {mdToText(streamingContent)}
                  <span className="inline-block w-2 h-4 bg-primary-500 animate-pulse ml-1" />
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 로딩 표시 (스트리밍 시작 전 또는 기존 방식) */}
        {(loading || (isStreaming && !streamingContent)) && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
              <Bot className="w-4 h-4 text-white" />
            </div>
            <div className="bg-white rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm border border-gray-100">
              <div className="flex gap-1">
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 입력 영역 */}
      <div className="p-4 border-t border-gray-200 bg-white rounded-b-2xl">
        <form onSubmit={handleSend} className="flex items-end gap-3">
          <div className="flex-1 relative">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="메시지를 입력하세요..."
              disabled={loading || isAuthenticating}
              rows={1}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-400"
              style={{ minHeight: '48px', maxHeight: '120px' }}
            />
          </div>
          <button
            type="submit"
            disabled={!input.trim() || loading || isAuthenticating}
            className="flex-shrink-0 w-12 h-12 bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            <Send className={`w-5 h-5 ${loading || isAuthenticating ? 'animate-pulse' : ''}`} />
          </button>
        </form>
      </div>
    </div>
  );
}


