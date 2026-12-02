import { Check, Copy, Download, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

interface RecoveryCodeDialogProps {
  open: boolean;
  code: string;
  title: string;
  description: string;
  onClose: () => void;
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

export function RecoveryCodeDialog({
  open,
  code,
  title,
  description,
  onClose,
}: RecoveryCodeDialogProps) {
  const { t } = useTranslation();
  const [copiedCode, setCopiedCode] = useState('');
  const copied = copiedCode === code;

  const handleCopy = async () => {
    try {
      await copyText(code);
      setCopiedCode(code);
      toast.success(t('auth.recoveryCopied'));
    } catch {
      toast.error(t('auth.copyFailed'));
    }
  };

  const handleDownload = () => {
    const blob = new Blob(
      [
        `${t('auth.downloadTitle', { appName: t('common.appName') })}\n\n${code}\n\n${t('auth.recoveryDownloadWarning')}\n`,
      ],
      { type: 'text/plain;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'ipungapps-recovery-code.txt';
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success(t('auth.recoveryDownloaded'));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="md"
      className="max-w-[28rem]"
      footer={
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:justify-end">
          <Button className="col-span-2 min-h-11 w-full sm:order-last sm:w-auto" onClick={onClose}>
            {t('auth.done')}
          </Button>
          <Button
            variant="secondary"
            className="min-h-11 w-full sm:w-auto"
            leftIcon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            onClick={() => void handleCopy()}
          >
            {copied ? t('auth.copied') : t('auth.copyCode')}
          </Button>
          <Button
            variant="secondary"
            className="min-h-11 w-full sm:w-auto"
            leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
            onClick={handleDownload}
          >
            {t('auth.saveCode')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col items-center text-center">
        <div className="animate-auth-pop flex h-16 w-16 items-center justify-center rounded-2xl bg-income-50 text-income-700 dark:bg-income-500/15 dark:text-income-300">
          <Check className="h-8 w-8" strokeWidth={2.5} aria-hidden="true" />
        </div>
        <code className="mt-6 w-full min-w-0 break-all rounded-2xl border border-dashed border-brand-300 bg-brand-50 px-3 py-4 text-center font-mono text-[clamp(0.75rem,4vw,1rem)] font-bold tracking-wider text-brand-800 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-100 sm:px-4 sm:text-lg">
          {code}
        </code>
        <div className="mt-5 flex min-w-0 gap-3 rounded-2xl bg-surface-muted p-4 text-left text-sm leading-relaxed text-content-muted">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-income-700" aria-hidden="true" />
          <p className="min-w-0 break-words">{t('auth.recoveryWarning')}</p>
        </div>
      </div>
    </Dialog>
  );
}
