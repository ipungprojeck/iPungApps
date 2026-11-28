import type { ReactNode } from 'react';
import { Inbox, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-surface-muted/40 px-6 py-12 text-center',
        className,
      )}
    >
      <div className="relative mb-5">
        <div
          className="absolute inset-0 rounded-2xl bg-primary-soft opacity-70 blur-xl"
          aria-hidden="true"
        />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-brand-600 shadow-soft ring-1 ring-brand-500/10 dark:text-brand-300">
          <Icon className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
        </div>
      </div>
      <h3 className="text-base font-semibold tracking-tight text-content">{title}</h3>
      {description && (
        <p className="mt-2 max-w-md text-sm leading-6 text-content-muted">{description}</p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
