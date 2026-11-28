export type QuickActionId =
  'income' | 'expense' | 'transfer' | 'sale' | 'debt' | 'budget' | 'savings' | 'reports';

export const quickActionIds: readonly QuickActionId[] = [
  'income',
  'expense',
  'transfer',
  'sale',
  'debt',
  'budget',
  'savings',
  'reports',
];

export const defaultQuickActionIds: QuickActionId[] = ['income', 'expense', 'transfer', 'sale'];

export function isQuickActionId(value: string): value is QuickActionId {
  return (quickActionIds as readonly string[]).includes(value);
}

export function normalizeQuickActionIds(values: readonly string[]): QuickActionId[] {
  const seen = new Set<QuickActionId>();
  const normalized: QuickActionId[] = [];
  for (const value of values) {
    if (isQuickActionId(value) && !seen.has(value)) {
      seen.add(value);
      normalized.push(value);
    }
  }
  return normalized.length > 0 ? normalized : [...defaultQuickActionIds];
}
