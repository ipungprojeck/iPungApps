import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export interface LogoProps {
  compact?: boolean;
  className?: string;
}

export function Logo({ compact = false, className }: LogoProps) {
  const { t } = useTranslation();

  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-gradient text-white shadow-glow">
        <svg viewBox="0 0 40 40" className="h-7 w-7" aria-hidden="true">
          <path
            d="M11 10.5h16.5a3 3 0 0 1 3 3v2H14a3 3 0 0 1-3-3v-2Z"
            fill="currentColor"
            opacity=".95"
          />
          <path
            d="M8 18h24a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3Z"
            fill="currentColor"
          />
          <path d="M25 23h7v7h-7a3.5 3.5 0 0 1 0-7Z" fill="#5b21b6" />
          <circle cx="25.5" cy="26.5" r="1.25" fill="currentColor" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col">
          <span className="text-lg font-bold leading-tight tracking-tight text-slate-950 dark:text-white">
            {t('common.appNamePrefix')}
            <span className="text-brand-700 dark:text-brand-400">{t('common.appNameSuffix')}</span>
          </span>
          <span className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400">
            {t('common.financeBusiness')}
          </span>
        </span>
      )}
    </span>
  );
}
