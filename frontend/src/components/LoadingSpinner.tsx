interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  message?: string;
}

export default function LoadingSpinner({ size = 'md', message }: LoadingSpinnerProps) {
  const sizeClasses = {
    sm: 'w-6 h-6 border-2',
    md: 'w-10 h-10 border-3',
    lg: 'w-16 h-16 border-4',
  };

  return (
    <div className="flex flex-col items-center justify-center gap-3">
      <div className="relative">
        <div className={`${sizeClasses[size]} border-primary-200 rounded-full`} />
        <div
          className={`absolute inset-0 ${sizeClasses[size]} border-primary-600 
                      border-t-transparent rounded-full animate-spin`}
        />
      </div>
      {message && <p className="text-sm text-gray-500">{message}</p>}
    </div>
  );
}





