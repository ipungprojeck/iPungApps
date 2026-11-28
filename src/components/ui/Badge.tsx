import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps {
  children: ReactNode;
  variant?: 'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'info' | 'violet';
  size?: 'sm' | 'md';
  dot?: boolean;
  className?: string;
}

const variantStyles = {
  neutral: 'bg-surface-muted text-content-muted ring-line',
  primary:
    'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/25',
  success:
    'bg-income-50 text-income-700 ring-income-200 dark:bg-income-500/15 dark:text-income-200 dark:ring-income-500/25',
  danger:
    'bg-expense-50 text-expense-700 ring-expense-200 dark:bg-expense-500/15 dark:text-expense-200 dark:ring-expense-500/25',
  warning:
    'bg-warning-50 text-warning-800 ring-warning-200 dark:bg-warning-500/15 dark:text-warning-200 dark:ring-warning-500/25',
  info: 'bg-info-50 text-info-700 ring-info-200 dark:bg-info-500/15 dark:text-info-200 dark:ring-info-500/25',
  violet:
    'bg-accent-50 text-accent-700 ring-accent-200 dark:bg-accent-500/15 dark:text-accent-200 dark:ring-accent-500/25',
} as const;

const sizeStyles = {
  sm: 'px-2 py-0.5 text-[11px]',
  md: 'px-2.5 py-1 text-xs',
} as const;

export function Badge({
  children,
  variant = 'neutral',
  size = 'md',
  dot = false,
  className,
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill font-semibold ring-1 ring-inset',
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}
