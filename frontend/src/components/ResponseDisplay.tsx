import { CheckCircle, XCircle, Clock, FileText } from 'lucide-react';
import type { QueryResponse } from '../types';
import { mdToText } from '../utils/mdToText';

interface ResponseDisplayProps {
  response: QueryResponse | null;
  loading: boolean;
  error: string | null;
}

export default function ResponseDisplay({ response, loading, error }: ResponseDisplayProps) {
  if (loading) {
    return (
      <div className="card p-8 animate-fade-in">
        <div className="flex flex-col items-center justify-center gap-4">
          <div className="relative">
            <div className="w-16 h-16 border-4 border-primary-200 rounded-full" />
            <div className="absolute inset-0 w-16 h-16 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
          </div>
          <div className="text-center">
            <p className="text-lg font-medium text-gray-700">검색 중...</p>
            <p className="text-sm text-gray-500 mt-1">AI가 당직표를 분석하고 있습니다</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card p-6 border-red-200 bg-red-50 animate-slide-up">
        <div className="flex items-start gap-3">
          <XCircle className="w-6 h-6 text-red-500 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-red-800">오류 발생</h3>
            <p className="text-red-600 mt-1">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!response) {
    return (
      <div className="card p-8 text-center animate-fade-in">
        <div className="w-20 h-20 mx-auto mb-4 bg-primary-100 rounded-full flex items-center justify-center">
          <FileText className="w-10 h-10 text-primary-600" />
        </div>
        <h3 className="text-xl font-semibold text-gray-700">당직표 조회 시스템</h3>
        <p className="text-gray-500 mt-2 max-w-md mx-auto">
          위 검색창에 질문을 입력하면 AI가 당직표에서 정보를 찾아 답변해드립니다.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-slide-up">
      {/* 답변 카드 */}
      <div className="card p-6">
        <div className="flex items-start gap-3 mb-4">
          {response.success ? (
            <CheckCircle className="w-6 h-6 text-green-500 flex-shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-6 h-6 text-red-500 flex-shrink-0 mt-0.5" />
          )}
          <h3 className="font-semibold text-gray-800 text-lg">답변</h3>
        </div>

        <div className="pl-9">
          <div className="prose prose-primary max-w-none">
            <p className="text-gray-700 whitespace-pre-wrap leading-relaxed">
              {mdToText(response.answer)}
            </p>
          </div>

          <div className="flex items-center gap-2 mt-4 text-sm text-gray-500">
            <Clock className="w-4 h-4" />
            <span>처리 시간: {response.processing_time.toFixed(2)}초</span>
          </div>
        </div>
      </div>

      {/* 참조 문서 */}
      {response.sources.length > 0 && (
        <div className="card p-6">
          <h4 className="font-semibold text-gray-700 mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary-600" />
            참조된 당직 정보 ({response.sources.length}건)
          </h4>

          <div className="space-y-3">
            {response.sources.map((source, idx) => (
              <SourceCard key={idx} source={source} index={idx + 1} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SourceCard({ source, index }: { source: QueryResponse['sources'][0]; index: number }) {
  const { metadata, score } = source;

  return (
    <div className="bg-gray-50 rounded-xl p-4 border border-gray-100 hover:border-primary-200 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-sm font-semibold">
            {index}
          </span>
          <div>
            <div className="font-medium text-gray-800">
              {metadata.date} {metadata.time_slot}
            </div>
            <div className="text-sm text-gray-600 mt-0.5">
              {metadata.employee} ({metadata.department}, {metadata.duty_type_label})
            </div>
            {metadata.phone && (
              <div className="text-xs text-gray-500 mt-0.5">
                📞 {metadata.phone}
              </div>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-medium text-primary-600">
            {(score * 100).toFixed(1)}%
          </div>
          <div className="text-xs text-gray-400">관련도</div>
        </div>
      </div>
    </div>
  );
}




