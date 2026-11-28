import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface FieldRenderProps {
  controlId: string;
  labelId: string | undefined;
  hintId: string | undefined;
  errorId: string | undefined;
  describedBy: string | undefined;
  labelledBy: string | undefined;
}

export interface FieldProps {
  id?: string | undefined;
  label?: ReactNode | undefined;
  hint?: ReactNode | undefined;
  error?: ReactNode | undefined;
  required?: boolean | undefined;
  containerClassName?: string | undefined;
  describedBy?: string | undefined;
  labelledBy?: string | undefined;
  children: (props: FieldRenderProps) => ReactNode;
}

function joinIds(...ids: Array<string | undefined>): string | undefined {
  const value = ids.filter((id): id is string => Boolean(id)).join(' ');
  return value || undefined;
}

export function Field({
  id,
  label,
  hint,
  error,
  required = false,
  containerClassName,
  describedBy,
  labelledBy,
  children,
}: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const labelId = label != null ? `${controlId}-label` : undefined;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  return (
    <div className={cn('flex min-w-0 flex-col gap-2', containerClassName)}>
      {labelId && (
        <label id={labelId} htmlFor={controlId} className="text-sm font-semibold text-content">
          {label}
          {required && (
            <span className="ml-1 text-expense-500" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children({
        controlId,
        labelId,
        hintId,
        errorId,
        describedBy: joinIds(hintId, errorId, describedBy),
        labelledBy: joinIds(labelId, labelledBy),
      })}
      {hintId && (
        <p id={hintId} className="text-xs leading-relaxed text-content-muted">
          {hint}
        </p>
      )}
      {errorId && (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium leading-relaxed text-expense-700 dark:text-expense-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}
