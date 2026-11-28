import { useId } from 'react';
import { cn } from '@/lib/utils';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  id?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
  size = 'md',
  className,
  id,
}: SwitchProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const labelId = label ? `${switchId}-label` : undefined;
  const descriptionId = description ? `${switchId}-description` : undefined;
  const isSmall = size === 'sm';

  return (
    <div className={cn('flex items-start gap-3', className)}>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-label={label ? undefined : description}
        aria-describedby={descriptionId}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className="inline-flex min-h-11 shrink-0 items-center rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:pointer-events-none disabled:opacity-50"
      >
        <span
          className={cn(
            'relative inline-flex shrink-0 items-center rounded-pill shadow-sm transition-colors duration-200 ease-premium motion-safe:active:scale-95 motion-reduce:transform-none motion-reduce:transition-none',
            isSmall ? 'h-6 w-11' : 'h-7 w-12',
            checked ? 'bg-brand-600 shadow-glow' : 'bg-line-strong',
          )}
        >
          <span
            className={cn(
              'absolute left-0.5 top-0.5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-premium motion-reduce:transform-none motion-reduce:transition-none',
              isSmall ? 'h-5 w-5' : 'h-6 w-6',
              checked ? 'translate-x-5' : 'translate-x-0',
            )}
          />
        </span>
      </button>
      {(label || description) && (
        <div className="min-w-0 pt-1.5">
          {labelId && (
            <label
              id={labelId}
              htmlFor={switchId}
              className="block text-sm font-semibold text-content"
            >
              {label}
            </label>
          )}
          {descriptionId && (
            <p id={descriptionId} className="mt-0.5 text-xs leading-relaxed text-content-muted">
              {description}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
