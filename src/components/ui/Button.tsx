import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-primary-gradient text-white shadow-glow hover:brightness-110 focus-visible:outline-brand-600 dark:shadow-brand-950/50',
  secondary:
    'border border-line bg-surface text-content shadow-sm hover:border-line-strong hover:bg-surface-muted focus-visible:outline-brand-500',
  ghost:
    'text-content-muted hover:bg-surface-muted hover:text-content focus-visible:outline-brand-500',
  danger:
    'bg-expense-600 text-white shadow-sm hover:bg-expense-700 focus-visible:outline-expense-600',
  success:
    'bg-income-600 text-white shadow-sm hover:bg-income-700 focus-visible:outline-income-600',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-11 rounded-xl px-3 text-sm',
  md: 'h-11 rounded-control px-4 text-sm',
  lg: 'h-12 rounded-control px-5 text-base',
  icon: 'h-11 w-11 rounded-xl',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant = 'primary',
    size = 'md',
    type = 'button',
    loading = false,
    leftIcon,
    rightIcon,
    fullWidth = false,
    disabled,
    children,
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 font-semibold transition-all duration-200 ease-premium hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none motion-reduce:transform-none motion-reduce:transition-none',
        variantStyles[variant],
        sizeStyles[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {children}
      {!loading && rightIcon}
    </button>
  );
});
