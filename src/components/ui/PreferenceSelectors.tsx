import { ChevronDown } from 'lucide-react';
import { useState, type SelectHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useMoney } from '@/hooks/useMoney';
import { usePreferences } from '@/hooks/usePreferences';
import { localeDefinitions } from '@/i18n';
import { currencyDefinitions, getCurrencySymbol } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import type { CurrencyCode } from '@/types';
import { Field } from './Field';

interface PreferenceSelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'value' | 'onChange'
> {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  hint?: string;
  compact?: boolean;
  options: Array<{ value: string; label: string; compactLabel: string }>;
}

function PreferenceSelect({
  value,
  onValueChange,
  label,
  hint,
  compact = false,
  options,
  className,
  id,
  ...props
}: PreferenceSelectProps) {
  const select = (controlId: string | undefined, describedBy: string | undefined) => (
    <div className={cn('relative shrink-0', compact ? 'w-auto min-w-[4.5rem]' : 'w-full min-w-0')}>
      <select
        {...props}
        id={controlId}
        value={value}
        aria-label={label}
        aria-describedby={describedBy}
        title={label}
        onChange={(event) => onValueChange(event.target.value)}
        className={cn(
          'w-full appearance-none rounded-xl border border-line bg-surface text-content shadow-sm transition-colors hover:border-line-strong focus-visible:border-brand-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50',
          compact ? 'h-11 pl-2.5 pr-6 text-xs font-semibold' : 'min-h-11 px-4 py-2.5 pr-10 text-sm',
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {compact ? option.compactLabel : option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className={cn(
          'pointer-events-none absolute text-content-muted',
          compact
            ? 'right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2'
            : 'right-3 top-1/2 h-4 w-4 -translate-y-1/2',
        )}
        aria-hidden="true"
      />
    </div>
  );

  if (compact) return select(id, undefined);

  return (
    <Field id={id} label={label} hint={hint} containerClassName={className}>
      {({ controlId, describedBy }) => select(controlId, describedBy)}
    </Field>
  );
}

type LanguageSelectProps = Omit<
  PreferenceSelectProps,
  'label' | 'options' | 'value' | 'onValueChange'
> & {
  value: string;
  onValueChange: (value: string) => void;
};

export function LanguageSelect({
  compact = false,
  className,
  value,
  onValueChange,
  ...props
}: LanguageSelectProps) {
  const { t } = useTranslation();
  return (
    <PreferenceSelect
      {...props}
      compact={compact}
      className={className}
      value={value}
      onValueChange={onValueChange}
      label={t('auth.language')}
      options={localeDefinitions.map((locale) => ({
        value: locale.code,
        label: `${locale.flag} ${t(locale.nameKey)}`,
        compactLabel: `${locale.flag} ${locale.code.toUpperCase()}`,
      }))}
    />
  );
}

type CurrencySelectProps = Omit<PreferenceSelectProps, 'label' | 'options'> & {
  value: CurrencyCode;
  onValueChange: (value: CurrencyCode) => void;
  label?: string;
};

export function CurrencySelect({
  compact = false,
  className,
  value,
  onValueChange,
  label,
  ...props
}: CurrencySelectProps) {
  const { t } = useTranslation();
  const { intlLocale } = useMoney();
  return (
    <PreferenceSelect
      {...props}
      compact={compact}
      className={className}
      value={value}
      onValueChange={onValueChange}
      label={label ?? t('settings.displayCurrency')}
      options={currencyDefinitions.map((currency) => ({
        value: currency.code,
        label: `${currency.flag} ${currency.code} · ${t(`currencies.names.${currency.code}`)}`,
        compactLabel: `${currency.flag} ${getCurrencySymbol(currency.code, intlLocale)}`,
      }))}
    />
  );
}

export function PreferenceControls({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const settings = useAuthStore((state) => state.settings);
  const { saveLanguage, saveDisplayCurrency } = usePreferences();
  const [saving, setSaving] = useState<'language' | 'currency' | null>(null);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const displayCurrency = settings?.displayCurrency ?? settings?.baseCurrency ?? 'IDR';

  const run = async (kind: 'language' | 'currency', action: () => Promise<void>) => {
    setSaving(kind);
    try {
      await action();
    } catch {
      toast.error(t('settings.saveFailed'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      <LanguageSelect
        compact={compact}
        value={language}
        disabled={saving != null}
        onValueChange={(locale) => void run('language', () => saveLanguage(locale))}
      />
      <CurrencySelect
        compact={compact}
        value={displayCurrency}
        disabled={saving != null}
        onValueChange={(currency) => void run('currency', () => saveDisplayCurrency(currency))}
      />
    </div>
  );
}
