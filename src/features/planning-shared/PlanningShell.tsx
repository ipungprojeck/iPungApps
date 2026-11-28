import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

interface PlanningShellProps {
  title: string;
  description: string;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function PlanningShell({
  title,
  description,
  eyebrow,
  actions,
  children,
}: PlanningShellProps) {
  const reduceMotion = useReducedMotion();

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <motion.header
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="mb-7 flex min-w-0 flex-col gap-5 sm:mb-9 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
              {eyebrow}
            </p>
          )}
          <h1 className="mt-2 text-title text-content">{title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-content-muted">{description}</p>
        </div>
        {actions && <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto">{actions}</div>}
      </motion.header>
      {children}
    </div>
  );
}

export function PlanningLoading({ label }: { label: string }) {
  return (
    <div className="grid gap-4 md:grid-cols-2" role="status" aria-label={label}>
      {[0, 1, 2, 3].map((item) => (
        <motion.div
          key={item}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: item * 0.05 }}
          className="rounded-2xl border border-line bg-surface p-5 shadow-card"
        >
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-2/3 animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
            </div>
          </div>
          <div className="mt-6 h-20 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" />
        </motion.div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}
