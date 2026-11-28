import { ArrowDown, ArrowUp, Check, Circle, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { cn } from '@/lib/utils';
import { financeColorOptions, financeIconOptions } from './financeOptions';

const iconsByName: Record<string, LucideIcon> = Object.fromEntries(
  financeIconOptions.map(({ value, Icon }) => [value, Icon]),
);

interface FinanceIconProps {
  name?: string | undefined;
  color?: string | undefined;
  className?: string;
}

export function FinanceIcon({ name, color, className }: FinanceIconProps) {
  const Icon = (name && iconsByName[name]) || Circle;
  const isHexColor = color ? /^#[0-9a-f]{6}$/i.test(color) : false;

  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface-muted',
        className,
      )}
      style={
        color ? { color, ...(isHexColor ? { backgroundColor: `${color}18` } : {}) } : undefined
      }
    >
      <Icon className="h-5 w-5" strokeWidth={1.9} />
    </span>
  );
}

interface AppearancePickerProps {
  namespace: 'wallets' | 'categories';
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  id?: string | undefined;
}

export function FinanceIconPicker({
  namespace,
  name,
  value,
  onChange,
  error,
  id,
}: AppearancePickerProps) {
  const { t } = useTranslation();

  return (
    <Field id={id} label={t(`${namespace}.icon`)} error={error}>
      {({ labelId, describedBy }) => (
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          className="grid grid-cols-5 gap-2 sm:grid-cols-9"
        >
          {financeIconOptions.map(({ value: iconValue, Icon }) => {
            const labelKey = `${namespace}.icons.${iconValue}`;
            const selected = value === iconValue;
            return (
              <label key={iconValue} className="relative min-w-0 cursor-pointer">
                <input
                  type="radio"
                  name={name}
                  value={iconValue}
                  checked={selected}
                  onChange={() => onChange(iconValue)}
                  aria-label={t(labelKey)}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    'relative flex h-11 min-w-0 items-center justify-center rounded-xl border border-line bg-surface text-content-muted transition-colors hover:border-line-strong hover:text-content peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500 peer-checked:border-brand-500 peer-checked:bg-brand-50 peer-checked:text-brand-700 dark:peer-checked:bg-brand-500/15 dark:peer-checked:text-brand-200',
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {selected && (
                    <Check
                      className="absolute right-1 top-1 h-3 w-3 text-brand-600 dark:text-brand-300"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </Field>
  );
}

export function FinanceColorPicker({
  namespace,
  name,
  value,
  onChange,
  error,
  id,
}: AppearancePickerProps) {
  const { t } = useTranslation();

  return (
    <Field id={id} label={t(`${namespace}.color`)} error={error}>
      {({ labelId, describedBy }) => (
        <div className="space-y-3" aria-describedby={describedBy}>
          <div
            role="radiogroup"
            aria-labelledby={labelId}
            className="grid grid-cols-5 gap-2 sm:grid-cols-10"
          >
            {financeColorOptions.map((color) => (
              <label key={color} className="relative min-w-0 cursor-pointer">
                <input
                  type="radio"
                  name={name}
                  value={color}
                  checked={value.toLowerCase() === color.toLowerCase()}
                  onChange={() => onChange(color)}
                  aria-label={t(`${namespace}.colorOption`, { color })}
                  className="peer sr-only"
                />
                <span
                  className="flex h-11 min-w-0 items-center justify-center rounded-xl border-2 border-transparent bg-surface shadow-sm ring-1 ring-line transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500 peer-checked:border-brand-500 peer-checked:ring-brand-500"
                  style={{ backgroundColor: color }}
                >
                  {value.toLowerCase() === color.toLowerCase() && (
                    <Check className="h-5 w-5 text-white drop-shadow" aria-hidden="true" />
                  )}
                </span>
              </label>
            ))}
          </div>
          <label className="flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-medium text-content">
            <span className="min-w-0 truncate">{t(`${namespace}.customColor`)}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="font-mono text-xs text-content-muted">{value.toUpperCase()}</span>
              <input
                type="color"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-label={t(`${namespace}.customColor`)}
                className="h-9 w-10 cursor-pointer rounded-lg border border-line bg-surface p-1"
              />
            </span>
          </label>
        </div>
      )}
    </Field>
  );
}

interface FinanceOrderControlsProps {
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: -1 | 1) => void;
  upLabel: string;
  downLabel: string;
  disabled?: boolean;
  movingDirection?: -1 | 1 | undefined;
}

export function FinanceOrderControls({
  canMoveUp,
  canMoveDown,
  onMove,
  upLabel,
  downLabel,
  disabled = false,
  movingDirection,
}: FinanceOrderControlsProps) {
  const busy = disabled || movingDirection !== undefined;

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        variant="ghost"
        size="icon"
        disabled={busy || !canMoveUp}
        loading={movingDirection === -1}
        aria-label={upLabel}
        title={upLabel}
        onClick={() => onMove(-1)}
      >
        {movingDirection !== -1 && <ArrowUp className="h-4 w-4" aria-hidden="true" />}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        disabled={busy || !canMoveDown}
        loading={movingDirection === 1}
        aria-label={downLabel}
        title={downLabel}
        onClick={() => onMove(1)}
      >
        {movingDirection !== 1 && <ArrowDown className="h-4 w-4" aria-hidden="true" />}
      </Button>
    </div>
  );
}
