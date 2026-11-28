import { MotionConfig, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { cn } from '@/lib/utils';
import { Button } from './Button';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  initialFocusRef?: RefObject<HTMLElement>;
  closeLabel?: string;
}

const sizeClasses: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
  initialFocusRef,
  closeLabel,
}: DialogProps) {
  const { t } = useTranslation();
  const resolvedCloseLabel = closeLabel ?? t('common.close');
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useDialogBehavior({ open, onClose, panelRef, initialFocusRef });

  if (typeof document === 'undefined') return null;

  return createPortal(
    <MotionConfig reducedMotion="user">
      {open && (
        <div
          key="dialog"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
        >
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
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            className={cn(
              'relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-3xl border border-line bg-surface-raised shadow-elevated outline-none sm:max-h-[calc(100dvh-3rem)] motion-reduce:transform-none motion-reduce:transition-none',
              sizeClasses[size],
              className,
            )}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(event) => event.stopPropagation()}
          >
            <div
              className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-brand-400/60 to-transparent"
              aria-hidden="true"
            />
            <header className="glass flex shrink-0 items-start gap-4 border-b border-line px-5 py-5 sm:px-7">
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
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7 sm:py-6">
              {children}
            </div>
            {footer !== undefined && footer !== null && (
              <footer className="flex shrink-0 flex-col-reverse gap-3 border-t border-line bg-surface-muted/60 px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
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

export const Modal = Dialog;
