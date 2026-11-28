import { format, isValid, parseISO } from 'date-fns';
import type { TFunction } from 'i18next';
import { getDefaultLabel } from '@/lib/defaults';
import { currencyDefinitions, getCurrencyFractionDigits } from '@/lib/currency';
import type { Category, CurrencyCode, Wallet } from '@/types';

export function majorToMinor(amount: number, currency: CurrencyCode): number {
  return Math.round(amount * 10 ** getCurrencyFractionDigits(currency));
}

export function minorToMajor(amountMinor: number, currency: CurrencyCode): number {
  return amountMinor / 10 ** getCurrencyFractionDigits(currency);
}

export function todayDate(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function localDateTimeValue(value?: string): string {
  return format(value ? new Date(value) : new Date(), "yyyy-MM-dd'T'HH:mm");
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = parseISO(value);
  return isValid(parsed) && format(parsed, 'yyyy-MM-dd') === value;
}

export function walletLabel(wallet: Wallet, t: TFunction): string {
  return getDefaultLabel(wallet.name, t);
}

export function categoryLabel(
  category: Category,
  categories: readonly Category[],
  t: TFunction,
): string {
  const parent = category.parentId
    ? categories.find((item) => item.id === category.parentId)
    : undefined;
  const label = getDefaultLabel(category.name, t);
  return parent ? `${getDefaultLabel(parent.name, t)} / ${label}` : label;
}

export function supportedCurrencyOptions(): Array<{ value: string; label: string }> {
  return currencyDefinitions.map(({ code }) => ({ value: code, label: code }));
}

type DefinedProperties<T> = {
  [Key in keyof T]-?: Exclude<T[Key], undefined>;
};

export function definedProperties<Value extends object>(value: Value): DefinedProperties<Value> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as DefinedProperties<Value>;
}
