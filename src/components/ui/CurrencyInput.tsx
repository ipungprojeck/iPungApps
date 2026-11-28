import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
} from 'react';
import { useMoney } from '@/hooks/useMoney';
import { getCurrencyFractionDigits } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { Input, type InputProps } from './Input';

export interface CurrencyInputProps extends Omit<
  InputProps,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'inputMode' | 'min' | 'max' | 'step'
> {
  value?: number | null;
  defaultValue?: number;
  onValueChange?: (value: number | undefined) => void;
  currency?: string;
  locale?: string;
}

interface CurrencyFormat {
  locale: string;
  decimalSeparator: string;
  groupSeparator: string;
  primaryGroupSize: number;
  secondaryGroupSize: number;
  maximumFractionDigits: number;
  localeDigits: string;
}

interface EditableAmount {
  negative: boolean;
  integer: string;
  fraction: string;
  hasDecimal: boolean;
  hasDigits: boolean;
}

function createCurrencyFormat(locale: string, currency: string): CurrencyFormat {
  const maximumFractionDigits = getCurrencyFractionDigits(currency);
  const numberFormatter = new Intl.NumberFormat(locale, {
    useGrouping: true,
    maximumFractionDigits,
  });
  const parts = numberFormatter.formatToParts(1234567.8);
  const integerParts = parts.filter((part) => part.type === 'integer');
  const digitFormatter = new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 0,
  });
  const localeDigits = Array.from({ length: 10 }, (_, digit) => digitFormatter.format(digit)).join(
    '',
  );
  const primaryGroupSize = integerParts[integerParts.length - 1]?.value.length ?? 3;
  const secondaryGroupSize =
    integerParts.length > 1
      ? (integerParts[integerParts.length - 2]?.value.length ?? primaryGroupSize)
      : primaryGroupSize;

  return {
    locale,
    decimalSeparator: parts.find((part) => part.type === 'decimal')?.value ?? '.',
    groupSeparator: parts.find((part) => part.type === 'group')?.value ?? '',
    primaryGroupSize,
    secondaryGroupSize,
    maximumFractionDigits,
    localeDigits,
  };
}

function normalizeDigits(value: string, localeDigits: string): string {
  const digits = Array.from(localeDigits);
  let normalized = '';

  for (const character of value) {
    if (character >= '0' && character <= '9') {
      normalized += character;
      continue;
    }
    const digitIndex = digits.indexOf(character);
    normalized += digitIndex >= 0 ? String(digitIndex) : character;
  }

  return normalized;
}

function localizeDigits(value: string, localeDigits: string): string {
  const digits = Array.from(localeDigits);
  return Array.from(value)
    .map((character) => digits[Number(character)] ?? character)
    .join('');
}

function parseEditableAmount(value: string, format: CurrencyFormat): EditableAmount | null {
  let normalized = normalizeDigits(value, format.localeDigits).replace(/\u2212/g, '-');

  if (/[eE]/.test(normalized)) {
    return null;
  }
  if (format.groupSeparator) {
    normalized = normalized.split(format.groupSeparator).join('');
  }
  normalized = normalized.replace(/[\s\u00a0\u202f]/g, '');

  let negative = false;
  if (normalized.startsWith('-')) {
    negative = true;
    normalized = normalized.slice(1);
  } else if (normalized.startsWith('+')) {
    normalized = normalized.slice(1);
  }

  const decimalIndex = normalized.indexOf(format.decimalSeparator);
  if (decimalIndex >= 0 && normalized.indexOf(format.decimalSeparator, decimalIndex + 1) >= 0) {
    return null;
  }

  const integerRaw = decimalIndex >= 0 ? normalized.slice(0, decimalIndex) : normalized;
  const fractionRaw = decimalIndex >= 0 ? normalized.slice(decimalIndex + 1) : '';

  if (!/^\d*$/.test(integerRaw) || !/^\d*$/.test(fractionRaw)) {
    return null;
  }

  return {
    negative,
    integer: integerRaw.replace(/^0+(?=\d)/, ''),
    fraction: fractionRaw.slice(0, format.maximumFractionDigits),
    hasDecimal: decimalIndex >= 0,
    hasDigits: integerRaw.length > 0 || fractionRaw.length > 0,
  };
}

function editableAmountToNumber(amount: EditableAmount): number | undefined {
  if (!amount.hasDigits) {
    return undefined;
  }

  const integer = amount.integer || '0';
  const fraction = amount.hasDecimal && amount.fraction ? `.${amount.fraction}` : '';
  const parsed = Number(`${amount.negative ? '-' : ''}${integer}${fraction}`);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return parsed === 0 ? 0 : parsed;
}

function groupInteger(value: string, format: CurrencyFormat): string {
  const normalized = value || '0';
  if (!format.groupSeparator) return localizeDigits(normalized, format.localeDigits);

  const groups: string[] = [];
  let end = normalized.length;
  let groupSize = format.primaryGroupSize;

  while (end > 0) {
    groups.unshift(normalized.slice(Math.max(0, end - groupSize), end));
    end -= groupSize;
    groupSize = format.secondaryGroupSize;
  }

  return groups
    .map((group) => localizeDigits(group, format.localeDigits))
    .join(format.groupSeparator);
}

function formatEditableAmount(amount: EditableAmount, format: CurrencyFormat): string {
  if (!amount.hasDigits) {
    if (amount.negative) {
      return '-';
    }
    if (!amount.hasDecimal) {
      return '';
    }
    return format.maximumFractionDigits > 0 ? `0${format.decimalSeparator}` : '0';
  }

  const sign = amount.negative ? '-' : '';
  const integer = groupInteger(amount.integer || '0', format);
  const fraction =
    amount.hasDecimal && format.maximumFractionDigits > 0
      ? `${format.decimalSeparator}${localizeDigits(amount.fraction, format.localeDigits)}`
      : '';

  return `${sign}${integer}${fraction}`;
}

function formatNumericValue(
  value: number | null | undefined,
  format: CurrencyFormat,
  normalized: boolean,
): string {
  if (value == null || !Number.isFinite(value)) {
    return '';
  }

  return new Intl.NumberFormat(format.locale, {
    useGrouping: true,
    minimumFractionDigits: normalized ? format.maximumFractionDigits : 0,
    maximumFractionDigits: format.maximumFractionDigits,
  }).format(value);
}

function finiteValue(value: number | null | undefined): number | undefined {
  return value != null && Number.isFinite(value) ? (value === 0 ? 0 : value) : undefined;
}

export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(
  function CurrencyInput(
    { value, defaultValue, onValueChange, currency, locale, className, onBlur, ...props },
    ref,
  ) {
    const money = useMoney();
    const currencyCode = (currency ?? money.displayCurrency).toUpperCase();
    const activeLocale = locale ?? money.intlLocale;
    const format = useMemo(
      () => createCurrencyFormat(activeLocale, currencyCode),
      [activeLocale, currencyCode],
    );
    const formatKey = `${activeLocale}:${currencyCode}`;
    const initialValue = value !== undefined ? value : defaultValue;
    const [display, setDisplay] = useState(() =>
      formatNumericValue(finiteValue(initialValue), format, false),
    );
    const amountRef = useRef<number | undefined>(finiteValue(initialValue));
    const lastEmittedRef = useRef<number | undefined>(undefined);
    const hasEmittedRef = useRef(false);
    const lastFormatRef = useRef(formatKey);

    useEffect(() => {
      const formatChanged = lastFormatRef.current !== formatKey;
      lastFormatRef.current = formatKey;

      if (value !== undefined) {
        if (!formatChanged && hasEmittedRef.current && Object.is(value, lastEmittedRef.current)) {
          return;
        }
        const nextValue = finiteValue(value);
        amountRef.current = nextValue;
        setDisplay(formatNumericValue(nextValue, format, false));
        hasEmittedRef.current = false;
        return;
      }

      if (formatChanged) {
        setDisplay(formatNumericValue(amountRef.current, format, false));
      }
    }, [format, formatKey, value]);

    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
      const amount = parseEditableAmount(event.currentTarget.value, format);
      if (!amount) {
        return;
      }

      const nextValue = editableAmountToNumber(amount);
      amountRef.current = nextValue;
      lastEmittedRef.current = nextValue;
      hasEmittedRef.current = true;
      setDisplay(formatEditableAmount(amount, format));
      onValueChange?.(nextValue);
    };

    const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
      const amount = parseEditableAmount(display, format);
      const nextValue = amount ? editableAmountToNumber(amount) : amountRef.current;
      amountRef.current = nextValue;

      if (amount?.hasDigits && nextValue === undefined) {
        setDisplay(formatEditableAmount(amount, format));
      } else {
        setDisplay(formatNumericValue(nextValue, format, true));
      }
      onBlur?.(event);
    };

    return (
      <Input
        {...props}
        ref={ref}
        type="text"
        inputMode="decimal"
        value={display}
        className={cn('pr-16 font-medium tabular-nums', className)}
        onChange={handleChange}
        onBlur={handleBlur}
        endAdornment={
          <span
            className="text-xs font-semibold tracking-wide text-content-muted"
            aria-hidden="true"
          >
            {currencyCode}
          </span>
        }
      />
    );
  },
);
