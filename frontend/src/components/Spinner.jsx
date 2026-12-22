import { Loader2 } from 'lucide-react';
import { LoadingPage } from './LoadingPage';

export function Spinner({ fullScreen = false, size = 'md', className = '', title, subtitle }) {
  if (fullScreen) {
    return <LoadingPage title={title} subtitle={subtitle} />;
  }

  const sizeClass =
    size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-8 w-8' : 'h-6 w-6';

  return (
    <Loader2
      className={`animate-spin text-indigo-600 dark:text-indigo-400 ${sizeClass} ${className}`}
      aria-label="Loading"
    />
  );
}
