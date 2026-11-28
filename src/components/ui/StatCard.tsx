import { useState, type ReactNode } from 'react';
import { Info, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { ResponsiveDialog } from '@/components/ui/ResponsiveDialog';
import { Tooltip } from '@/components/ui/Tooltip';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';

export type StatCardTone =
  | 'brand'
  | 'income'
  | 'expense'
  | 'warning'
  | 'danger'
  | 'amber'
  | 'emerald'
  | 'sky'
  | 'violet'
  | 'neutral';

const toneClasses: Record<StatCardTone, string> = {
  brand: 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300',
  income: 'bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300',
  expense: 'bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300',
  warning: 'bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300',
  danger: 'bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  neutral: 'bg-surface-muted text-content-muted',
};

export interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  /** Longer explanation shown from the info icon (hover tooltip / tap sheet). */
  info?: ReactNode;
  icon: LucideIcon;
  tone?: StatCardTone;
  delta?: ReactNode;
  alert?: boolean;
  masked?: boolean;
  maskedLabel?: string;
  className?: string;
}

function StatCardInfo({ label, content }: { label: string; content: ReactNode }) {
  const { t } = useTranslation();
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [open, setOpen] = useState(false);
  const trigger = (
    <button
      type="button"
      aria-label={t('common.moreInfo')}
      onClick={() => setOpen(true)}
      className="relative -m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-content-subtle transition-colors hover:bg-surface-muted hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
    >
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );

  return (
    <>
      {canHover ? <Tooltip content={content}>{trigger}</Tooltip> : trigger}
      <ResponsiveDialog open={open} onClose={() => setOpen(false)} title={label}>
        <p className="text-sm leading-relaxed text-content-muted">{content}</p>
      </ResponsiveDialog>
    </>
  );
}

export function StatCard({
  label,
  value,
  hint,
  info,
  icon: Icon,
  tone = 'brand',
  delta,
  alert = false,
  masked = false,
  maskedLabel,
  className,
}: StatCardProps) {
  return (
    <Card
      className={cn(
        'relative h-full overflow-hidden transition-[transform,box-shadow] duration-300 ease-premium hover:-translate-y-0.5 hover:shadow-soft motion-reduce:transform-none motion-reduce:transition-none',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-brand-500/[0.07] to-transparent dark:from-brand-400/[0.1]"
      />
      <div className="relative flex h-full min-w-0 flex-col gap-2 p-3.5 sm:p-4">
        <div className="flex items-start justify-between gap-1.5">
          <span
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
              toneClasses[tone],
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 items-center gap-1">
            {alert && (
              <span className="relative mr-0.5 flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-expense-400 opacity-75 motion-reduce:hidden" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-expense-500" />
              </span>
            )}
            {delta}
            {info !== undefined && <StatCardInfo label={label} content={info} />}
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase leading-4 tracking-wide text-content-muted">
            {label}
          </p>
          <p
            className="mt-0.5 min-w-0 font-bold leading-tight tracking-tight text-content tabular-nums [overflow-wrap:anywhere]"
            style={{ fontSize: 'clamp(0.95rem, 4vw, 1.35rem)' }}
            {...(masked && maskedLabel ? { 'aria-label': maskedLabel } : {})}
          >
            {masked ? (
              <span aria-hidden="true" className="tracking-[0.15em]">
                ••••••
              </span>
            ) : (
              value
            )}
          </p>
        </div>
        <p
          className="mt-auto min-w-0 truncate text-[11px] leading-4 text-content-muted"
          {...(typeof hint === 'string' ? { title: hint } : {})}
        >
          {hint ?? '\u00a0'}
        </p>
      </div>
    </Card>
  );
}

export function StatGrid({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div
      className={cn(
        'grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4',
        className,
      )}
      {...(label ? { 'aria-label': label } : {})}
    >
      {children}
    </div>
  );
}
