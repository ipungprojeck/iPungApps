import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Field } from './Field';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string | undefined;
  startAdornment?: ReactNode;
  endAdornment?: ReactNode;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    hint,
    error,
    startAdornment,
    endAdornment,
    containerClassName,
    className,
    disabled,
    required,
    'aria-describedby': ariaDescribedby,
    'aria-labelledby': ariaLabelledby,
    'aria-invalid': ariaInvalid,
    ...props
  },
  ref,
) {
  const hasStartAdornment = startAdornment != null;
  const hasEndAdornment = endAdornment != null;

  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      containerClassName={containerClassName}
      describedBy={ariaDescribedby}
      labelledBy={ariaLabelledby}
    >
      {({ controlId, describedBy, labelledBy }) => (
        <div className="relative min-w-0">
          {hasStartAdornment && (
            <span className="pointer-events-none absolute inset-y-0 left-4 z-10 flex items-center text-content-muted">
              {startAdornment}
            </span>
          )}
          <input
            {...props}
            ref={ref}
            id={controlId}
            disabled={disabled}
            required={required}
            aria-describedby={describedBy}
            aria-labelledby={labelledBy}
            aria-invalid={error ? true : ariaInvalid}
            className={cn(
              'min-h-11 w-full rounded-control border border-line bg-surface px-4 py-2.5 text-sm text-content shadow-sm transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-premium placeholder:text-content-subtle focus-visible:border-brand-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.995] motion-reduce:transform-none motion-reduce:transition-none',
              error
                ? 'border-expense-500 hover:border-expense-500 focus-visible:border-expense-500'
                : 'hover:border-line-strong',
              hasStartAdornment && 'pl-11',
              hasEndAdornment && 'pr-16',
              className,
            )}
          />
          {hasEndAdornment && (
            <span className="absolute inset-y-0 right-2 z-10 flex items-center text-content-muted">
              {endAdornment}
            </span>
          )}
        </div>
      )}
    </Field>
  );
});
