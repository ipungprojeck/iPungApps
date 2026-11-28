import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Input, type InputProps } from './Input';

export interface SearchInputProps extends Omit<
  InputProps,
  'type' | 'startAdornment' | 'endAdornment'
> {
  onSearch?: (value: string) => void;
  searchLabel?: string;
  clearLabel?: string;
}

function toText(value: string | number | readonly string[] | undefined): string {
  return value == null ? '' : String(value);
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  {
    value,
    defaultValue,
    onChange,
    onKeyDown,
    onSearch,
    searchLabel,
    clearLabel,
    label,
    className,
    disabled,
    readOnly,
    'aria-label': ariaLabel,
    ...props
  },
  ref,
) {
  const { t } = useTranslation();
  const resolvedSearchLabel = searchLabel ?? t('common.search');
  const resolvedClearLabel = clearLabel ?? t('common.clearSearch');
  const controlled = value !== undefined;
  const [query, setQuery] = useState(() => toText(controlled ? value : defaultValue));
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (controlled) {
      setQuery(toText(value));
    }
  }, [controlled, value]);

  const setInputRef = (input: HTMLInputElement | null) => {
    inputRef.current = input;
    if (typeof ref === 'function') {
      ref(input);
    } else if (ref) {
      ref.current = input;
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!controlled) {
      setQuery(event.currentTarget.value);
    }
    onChange?.(event);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.key === 'Enter' && !event.defaultPrevented && !event.nativeEvent.isComposing) {
      onSearch?.(event.currentTarget.value);
    }
  };

  const clearInput = () => {
    setQuery('');
    const input = inputRef.current;
    if (input) {
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      valueSetter?.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  return (
    <Input
      {...props}
      ref={setInputRef}
      type="search"
      value={query}
      {...(label !== undefined ? { label } : {})}
      className={cn('[&::-webkit-search-cancel-button]:appearance-none', className)}
      disabled={disabled}
      readOnly={readOnly}
      aria-label={ariaLabel ?? (label ? undefined : resolvedSearchLabel)}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      startAdornment={<Search className="h-4 w-4" aria-hidden="true" />}
      endAdornment={
        query.length > 0 ? (
          <button
            type="button"
            disabled={disabled || readOnly}
            aria-label={resolvedClearLabel}
            title={resolvedClearLabel}
            onClick={clearInput}
            className={cn(
              'inline-flex h-11 w-11 items-center justify-center rounded-lg text-content-muted transition-colors duration-200 ease-premium hover:bg-surface-muted hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-95 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none',
            )}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : undefined
      }
    />
  );
});
