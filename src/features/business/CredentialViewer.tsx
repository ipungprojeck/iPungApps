import { useState } from 'react';
import { ClipboardCheck, Copy, Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import type { CredentialPayload } from '@/types';

const CLIPBOARD_CLEAR_MS = 30_000;
const MASK = '••••••••';

interface CredentialViewerProps {
  payload: CredentialPayload;
}

interface SecretRowProps {
  label: string;
  value: string;
  masked?: boolean;
}

function SecretRow({ label, value, masked = false }: SecretRowProps) {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(!masked);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
      toast.success(t('business.credentials.copied'));
      window.setTimeout(() => {
        void navigator.clipboard.writeText('').catch(() => undefined);
      }, CLIPBOARD_CLEAR_MS);
    } catch {
      toast.error(t('business.credentials.copyFailed'));
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/40 px-3 py-2">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
          {label}
        </p>
        <p className="truncate font-mono text-sm text-content" title={revealed ? undefined : MASK}>
          {revealed || !masked ? value : MASK}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {masked && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={
              revealed ? t('business.credentials.hide') : t('business.credentials.reveal')
            }
            title={revealed ? t('business.credentials.hide') : t('business.credentials.reveal')}
            onClick={() => setRevealed((current) => !current)}
          >
            {revealed ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('business.credentials.copy')}
          title={t('business.credentials.copy')}
          onClick={() => void copy()}
        >
          {copied ? (
            <ClipboardCheck className="h-4 w-4 text-income-700" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
      </div>
    </div>
  );
}

export function CredentialViewer({ payload }: CredentialViewerProps) {
  const { t } = useTranslation();
  const rows: Array<{ key: string; label: string; value: string; masked?: boolean }> = [
    { key: 'email', label: t('business.credentials.email'), value: payload.email },
    {
      key: 'password',
      label: t('business.credentials.password'),
      value: payload.password,
      masked: true,
    },
    {
      key: 'profileName',
      label: t('business.credentials.profileName'),
      value: payload.profileName,
    },
    { key: 'pin', label: t('business.credentials.pin'), value: payload.pin, masked: true },
    {
      key: 'recoveryEmail',
      label: t('business.credentials.recoveryEmail'),
      value: payload.recoveryEmail,
    },
    {
      key: 'backupCodes',
      label: t('business.credentials.backupCodes'),
      value: payload.backupCodes,
      masked: true,
    },
    ...payload.customFields.map((field, index) => ({
      key: `custom-${index}`,
      label: field.label,
      value: field.value,
    })),
  ].filter((row) => row.value !== '');

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line-strong px-3 py-4 text-sm text-content-muted">
        {t('business.credentials.empty')}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <SecretRow
          key={row.key}
          label={row.label}
          value={row.value}
          {...(row.masked ? { masked: true } : {})}
        />
      ))}
      <p className="text-[11px] text-content-muted">{t('business.credentials.clipboardHint')}</p>
    </div>
  );
}
