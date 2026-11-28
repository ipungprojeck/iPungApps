import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useMoney } from '@/hooks/useMoney';
import { cn } from '@/lib/utils';
import type { CurrencyCode } from '@/types';
import type { FormatMoneyOptions } from '@/lib/currency';

export interface MoneyProps extends Omit<ComponentPropsWithoutRef<'span'>, 'children'> {
  amountMinor: number;
  currency?: CurrencyCode;
  exchangeRate?: number;
  exchangeRateBase?: CurrencyCode;
  convert?: boolean;
  animate?: boolean;
  currencyDisplay?: FormatMoneyOptions['currencyDisplay'];
  showPositiveSign?: boolean;
}

export function Money({
  amountMinor,
  currency,
  exchangeRate,
  exchangeRateBase,
  convert = true,
  animate: shouldAnimate = true,
  currencyDisplay,
  showPositiveSign,
  className,
  'aria-label': ariaLabel,
  ...props
}: MoneyProps) {
  const money = useMoney();
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const originalCurrency = currency ?? money.displayCurrency;
  const targetCurrency = convert ? money.displayCurrency : originalCurrency;
  const target = money.convert(amountMinor, originalCurrency, {
    convert,
    ...(exchangeRate != null ? { exchangeRate } : {}),
    ...(exchangeRateBase ? { historicalBaseCurrency: exchangeRateBase } : {}),
  });
  const [displayed, setDisplayed] = useState<number | null>(target);
  const previous = useRef<number | null>(target);

  useEffect(() => {
    const from = previous.current;
    if (target == null || from == null || reduceMotion || !shouldAnimate || from === target) {
      previous.current = target;
      setDisplayed(target);
      return;
    }
    const start = performance.now();
    const duration = 450;
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = Math.round(from + (target - from) * eased);
      previous.current = value;
      setDisplayed(value);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        previous.current = target;
        setDisplayed(target);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion, shouldAnimate, target]);

  const formatOptions: FormatMoneyOptions = {
    ...(currencyDisplay ? { currencyDisplay } : {}),
    ...(showPositiveSign ? { showPositiveSign } : {}),
  };
  const formattedTarget =
    target == null ? '—' : money.format(target, targetCurrency, formatOptions);
  const formattedDisplayed =
    target == null ? '—' : money.format(displayed ?? target, targetCurrency, formatOptions);

  return (
    <span
      {...props}
      className={cn('inline-block tabular-nums', className)}
      aria-label={ariaLabel ?? formattedTarget}
      data-money=""
      data-currency={targetCurrency}
    >
      <span aria-hidden="true">{formattedDisplayed}</span>
    </span>
  );
}
