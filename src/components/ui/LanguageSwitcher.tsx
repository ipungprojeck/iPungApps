import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { changeLanguage, localeDefinitions } from '@/i18n';
import { cn } from '@/lib/utils';

export function LanguageSwitcher({
  className,
  onChange,
}: {
  className?: string;
  onChange?: (language: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;

  const selectLanguage = (nextLanguage: string) => {
    void changeLanguage(nextLanguage);
    onChange?.(nextLanguage);
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1 shadow-sm',
        className,
      )}
      role="group"
      aria-label={t('auth.language')}
    >
      <Languages className="ml-1.5 h-4 w-4 text-content-muted" aria-hidden="true" />
      {localeDefinitions.map((locale) => (
        <button
          key={locale.code}
          type="button"
          onClick={() => selectLanguage(locale.code)}
          aria-pressed={language.startsWith(locale.code)}
          className={cn(
            'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2.5 text-xs font-bold uppercase transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-95 motion-reduce:transform-none motion-reduce:transition-none',
            language.startsWith(locale.code)
              ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200'
              : 'text-content-muted hover:bg-surface-muted hover:text-content',
          )}
        >
          <span aria-hidden="true">{locale.flag}</span>
          <span className="sr-only">{t(locale.nameKey)}</span>
        </button>
      ))}
    </div>
  );
}
