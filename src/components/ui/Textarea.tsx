import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Field } from './Field';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string | undefined;
  containerClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    id,
    label,
    hint,
    error,
    containerClassName,
    className,
    disabled,
    required,
    rows = 4,
    'aria-describedby': ariaDescribedby,
    'aria-labelledby': ariaLabelledby,
    'aria-invalid': ariaInvalid,
    ...props
  },
  ref,
) {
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
        <textarea
          {...props}
          ref={ref}
          id={controlId}
          rows={rows}
          disabled={disabled}
          required={required}
          aria-describedby={describedBy}
          aria-labelledby={labelledBy}
          aria-invalid={error ? true : ariaInvalid}
          className={cn(
            'min-h-11 w-full resize-y rounded-control border border-line bg-surface px-4 py-3 text-sm leading-6 text-content shadow-sm transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-premium placeholder:text-content-subtle focus-visible:border-brand-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:active:scale-[0.995] motion-reduce:transform-none motion-reduce:transition-none',
            error
              ? 'border-expense-500 hover:border-expense-500 focus-visible:border-expense-500'
              : 'hover:border-line-strong',
            className,
          )}
        />
      )}
    </Field>
  );
});
