import { forwardRef, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Field } from './Field';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string | undefined;
  options?: SelectOption[];
  placeholder?: string;
  containerClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    id,
    label,
    hint,
    error,
    options = [],
    placeholder,
    containerClassName,
    className,
    disabled,
    required,
    multiple,
    children,
    'aria-describedby': ariaDescribedby,
    'aria-labelledby': ariaLabelledby,
    'aria-invalid': ariaInvalid,
    ...props
  },
  ref,
) {
  const hasChildren = children != null;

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
          <select
            {...props}
            ref={ref}
            id={controlId}
            disabled={disabled}
            required={required}
            multiple={multiple}
            aria-describedby={describedBy}
            aria-labelledby={labelledBy}
            aria-invalid={error ? true : ariaInvalid}
            className={cn(
              'min-h-11 w-full rounded-control border border-line bg-surface py-2.5 pl-4 text-sm text-content shadow-sm transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-premium focus-visible:border-brand-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.995] motion-reduce:transform-none motion-reduce:transition-none',
              error
                ? 'border-expense-500 hover:border-expense-500 focus-visible:border-expense-500'
                : 'hover:border-line-strong',
              multiple ? 'pr-4' : 'appearance-none pr-11',
              className,
            )}
          >
            {placeholder && !multiple && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {hasChildren
              ? children
              : options.map((option) => (
                  <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                  </option>
                ))}
          </select>
          {!multiple && (
            <ChevronDown
              className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-content-muted"
              aria-hidden="true"
            />
          )}
        </div>
      )}
    </Field>
  );
});
