import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Input, type InputProps } from './Input';

export interface PasswordInputProps extends Omit<
  InputProps,
  'type' | 'startAdornment' | 'endAdornment'
> {
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ showPasswordLabel, hidePasswordLabel, disabled, ...props }, ref) {
    const { t } = useTranslation();
    const [showPassword, setShowPassword] = useState(false);
    const toggleLabel = showPassword
      ? (hidePasswordLabel ?? t('common.hidePassword'))
      : (showPasswordLabel ?? t('common.showPassword'));

    return (
      <Input
        {...props}
        ref={ref}
        type={showPassword ? 'text' : 'password'}
        disabled={disabled}
        endAdornment={
          <button
            type="button"
            disabled={disabled}
            aria-label={toggleLabel}
            aria-pressed={showPassword}
            title={toggleLabel}
            onClick={() => setShowPassword((current) => !current)}
            className={cn(
              'inline-flex h-11 w-11 items-center justify-center rounded-lg text-content-muted transition-colors duration-200 ease-premium hover:bg-surface-muted hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-95 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none',
            )}
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        }
      />
    );
  },
);
