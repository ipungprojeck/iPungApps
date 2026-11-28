import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '@/store/uiStore';
import type { ThemePreference } from '@/types';
import { cn } from '@/lib/utils';
import { Button } from './Button';

const themes: { value: ThemePreference; icon: typeof Sun }[] = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
];

export function ThemeToggle({
  compact = false,
  className,
  onChange,
}: {
  compact?: boolean;
  className?: string;
  onChange?: (theme: ThemePreference) => void;
}) {
  const { t } = useTranslation();
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);

  return (
    <div
      className={cn(
        'inline-flex w-fit items-center gap-1 rounded-xl border border-line bg-surface-muted/70 p-1 shadow-sm',
        compact && 'gap-0.5',
        className,
      )}
      role="group"
      aria-label={t('settings.theme')}
    >
      {themes.map(({ value, icon: Icon }) => (
        <Button
          key={value}
          variant={theme === value ? 'primary' : 'ghost'}
          size="icon"
          className={cn('rounded-lg', theme !== value && 'text-content-muted')}
          aria-label={t(`common.${value}Mode`)}
          aria-pressed={theme === value}
          title={t(`common.${value}Mode`)}
          onClick={() => {
            setTheme(value);
            onChange?.(value);
          }}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </Button>
      ))}
    </div>
  );
}
