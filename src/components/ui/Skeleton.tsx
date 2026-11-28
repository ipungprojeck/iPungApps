import { cn } from '@/lib/utils';

export interface SkeletonProps {
  className?: string;
  variant?: 'text' | 'circular' | 'rectangular';
}

const variantStyles = {
  text: 'h-4 w-full rounded-md',
  circular: 'aspect-square h-10 w-10 shrink-0 rounded-full',
  rectangular: 'h-24 w-full rounded-xl',
} as const;

export function Skeleton({ className, variant = 'rectangular' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative overflow-hidden bg-surface-muted ring-1 ring-inset ring-line/60',
        variantStyles[variant],
        className,
      )}
    >
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent motion-reduce:animate-none dark:via-white/10" />
    </div>
  );
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  const lineCount = Number.isFinite(lines) ? Math.max(1, Math.floor(lines)) : 3;

  return (
    <div aria-hidden="true" className={cn('space-y-2.5', className)}>
      {Array.from({ length: lineCount }, (_, index) => (
        <Skeleton
          key={index}
          variant="text"
          className={index === lineCount - 1 && lineCount > 1 ? 'w-3/4' : ''}
        />
      ))}
    </div>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('rounded-2xl border border-line bg-surface p-5 shadow-card', className)}
    >
      <div className="flex items-center gap-3">
        <Skeleton variant="circular" />
        <div className="flex-1 space-y-2.5">
          <Skeleton variant="text" className="h-4 w-1/3" />
          <Skeleton variant="text" className="h-3 w-1/4" />
        </div>
      </div>
      <div className="mt-6">
        <SkeletonText />
      </div>
    </div>
  );
}
