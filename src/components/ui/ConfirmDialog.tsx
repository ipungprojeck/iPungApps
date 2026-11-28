import { CircleHelp, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Button } from './Button';
import { Dialog } from './Dialog';

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  tone?: 'danger' | 'primary';
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  loading = false,
  tone = 'danger',
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  const resolvedConfirmLabel = confirmLabel ?? t('common.confirm');
  const resolvedCancelLabel = cancelLabel ?? t('common.cancel');
  const isDanger = tone === 'danger';
  const Icon = isDanger ? TriangleAlert : CircleHelp;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      {...(description !== undefined ? { description } : {})}
      size="sm"
      footer={
        <>
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={loading}
            className="flex-1 sm:flex-none"
          >
            {resolvedCancelLabel}
          </Button>
          <Button
            variant={isDanger ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={loading}
            className="flex-1 sm:flex-none"
          >
            {resolvedConfirmLabel}
          </Button>
        </>
      }
    >
      <div
        className={cn(
          'mx-auto flex h-12 w-12 items-center justify-center rounded-2xl',
          isDanger
            ? 'bg-expense-50 text-expense-700 dark:bg-expense-950/50 dark:text-expense-400'
            : 'bg-brand-50 text-brand-600 dark:bg-brand-950/50 dark:text-brand-400',
        )}
      >
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
    </Dialog>
  );
}
