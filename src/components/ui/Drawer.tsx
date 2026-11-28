import { MotionConfig, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { cn } from '@/lib/utils';
import { Button } from './Button';

export interface DrawerProps {
  id?: string;
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  side?: 'left' | 'right' | 'bottom';
  className?: string;
  closeLabel?: string;
}

const sideClasses: Record<NonNullable<DrawerProps['side']>, string> = {
  left: 'inset-y-0 left-0 h-full w-[min(22rem,88vw)] max-w-[88vw] rounded-r-3xl border-y border-r',
  right:
    'inset-y-0 right-0 h-full w-[min(22rem,88vw)] max-w-[88vw] rounded-l-3xl border-y border-l',
  bottom: 'inset-x-0 bottom-0 max-h-[90dvh] w-full max-w-none rounded-t-3xl border-x border-t',
};

const sideOffsets: Record<NonNullable<DrawerProps['side']>, { x: string; y: string }> = {
  left: { x: '-100%', y: '0%' },
  right: { x: '100%', y: '0%' },
  bottom: { x: '0%', y: '100%' },
};

export function Drawer({
  id,
  open,
  onClose,
  title,
  description,
  children,
  footer,
  side = 'right',
  className,
  closeLabel,
}: DrawerProps) {
  const { t } = useTranslation();
  const resolvedCloseLabel = closeLabel ?? t('common.close');
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const offset = sideOffsets[side];

  useDialogBehavior({ open, onClose, panelRef });

  if (typeof document === 'undefined') return null;

  return createPortal(
    <MotionConfig reducedMotion="user">
      {open && (
        <div key="drawer" className="fixed inset-0 z-[100]">
          <motion.div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm dark:bg-slate-950/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            ref={panelRef}
            id={id}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            className={cn(
              'absolute flex flex-col overflow-hidden border-line bg-surface-raised shadow-elevated outline-none motion-reduce:transform-none motion-reduce:transition-none',
              sideClasses[side],
              className,
            )}
            initial={{ x: offset.x, y: offset.y }}
            animate={{ x: '0%', y: '0%' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(event) => event.stopPropagation()}
          >
            <div
              className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-brand-400/60 to-transparent"
              aria-hidden="true"
            />
            {side === 'bottom' && (
              <div className="flex h-5 shrink-0 items-center justify-center" aria-hidden="true">
                <span className="h-1 w-10 rounded-pill bg-line-strong" />
              </div>
            )}
            <header className="glass flex shrink-0 items-start gap-4 border-b border-line px-5 py-5 sm:px-6">
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-title text-content">
                  {title}
                </h2>
                {description && (
                  <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-content-muted">
                    {description}
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="-mr-2 -mt-2 shrink-0 text-content-muted"
                aria-label={resolvedCloseLabel}
                data-dialog-close
                onClick={onClose}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </Button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
              {children}
            </div>
            {footer !== undefined && footer !== null && (
              <footer className="flex shrink-0 flex-col-reverse gap-3 border-t border-line bg-surface-muted/60 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
                {footer}
              </footer>
            )}
          </motion.div>
        </div>
      )}
    </MotionConfig>,
    document.body,
  );
}
