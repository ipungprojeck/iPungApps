import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

const DISMISS_KEY = 'ipungapps-install-dismissed';

export function InstallPromptBanner() {
  const { t } = useTranslation();
  const { available, installed, install } = useInstallPrompt();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);

  if (!available || installed || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      return;
    }
  };

  const handleInstall = async () => {
    setBusy(true);
    try {
      await install();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="print-hide mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 p-4 dark:border-brand-800 dark:bg-brand-950/40">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-gradient text-white shadow-glow">
          <Download className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-content">{t('install.title')}</p>
          <p className="mt-0.5 text-xs text-content-muted">{t('install.description')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" loading={busy} onClick={() => void handleInstall()}>
            {t('install.action')}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-content-muted"
            aria-label={t('install.dismiss')}
            onClick={dismiss}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
