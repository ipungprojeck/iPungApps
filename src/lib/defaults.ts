import { db } from '@/db';
import type { Category, Wallet } from '@/types';
import type { TFunction } from 'i18next';

export const defaultWalletSeeds: Array<
  Omit<Pick<Wallet, 'name' | 'type' | 'color' | 'icon' | 'sortOrder'>, 'currency'>
> = [
  {
    name: 'defaults.wallets.cash',
    type: 'cash',
    color: '#10b981',
    icon: 'wallet',
    sortOrder: 0,
  },
  {
    name: 'defaults.wallets.bank',
    type: 'bank',
    color: '#6366f1',
    icon: 'landmark',
    sortOrder: 1,
  },
  {
    name: 'defaults.wallets.eWallet',
    type: 'e_wallet',
    color: '#8b5cf6',
    icon: 'smartphone',
    sortOrder: 2,
  },
];

export const DEBT_PROFIT_CATEGORY_NAME = 'defaults.categories.debtProfit';
export const BUSINESS_PROFIT_CATEGORY_NAME = 'defaults.categories.businessProfit';

export const defaultCategorySeeds: Array<Pick<Category, 'name' | 'kind' | 'color' | 'icon'>> = [
  {
    name: DEBT_PROFIT_CATEGORY_NAME,
    kind: 'income',
    color: '#0ea5e9',
    icon: 'chart',
  },
  { name: 'defaults.categories.salary', kind: 'income', color: '#10b981', icon: 'briefcase' },
  { name: 'defaults.categories.freelance', kind: 'income', color: '#14b8a6', icon: 'laptop' },
  { name: 'defaults.categories.investment', kind: 'income', color: '#6366f1', icon: 'chart' },
  { name: 'defaults.categories.gift', kind: 'income', color: '#8b5cf6', icon: 'gift' },
  { name: 'defaults.categories.foodDrinks', kind: 'expense', color: '#f43f5e', icon: 'utensils' },
  { name: 'defaults.categories.transport', kind: 'expense', color: '#f59e0b', icon: 'car' },
  { name: 'defaults.categories.shopping', kind: 'expense', color: '#ec4899', icon: 'shopping-bag' },
  { name: 'defaults.categories.bills', kind: 'expense', color: '#6366f1', icon: 'receipt' },
  { name: 'defaults.categories.health', kind: 'expense', color: '#10b981', icon: 'heart' },
  {
    name: 'defaults.categories.entertainment',
    kind: 'expense',
    color: '#8b5cf6',
    icon: 'film',
  },
  { name: 'defaults.categories.education', kind: 'expense', color: '#3b82f6', icon: 'book' },
  { name: 'defaults.categories.other', kind: 'expense', color: '#64748b', icon: 'circle' },
];

const legacyWalletNames: Record<string, string> = {
  Cash: 'defaults.wallets.cash',
  Bank: 'defaults.wallets.bank',
  'E-Wallet': 'defaults.wallets.eWallet',
};

const legacyCategoryNames: Record<string, string> = {
  Salary: 'defaults.categories.salary',
  Freelance: 'defaults.categories.freelance',
  Investment: 'defaults.categories.investment',
  Gift: 'defaults.categories.gift',
  'Food & Drinks': 'defaults.categories.foodDrinks',
  Transport: 'defaults.categories.transport',
  Shopping: 'defaults.categories.shopping',
  Bills: 'defaults.categories.bills',
  Health: 'defaults.categories.health',
  Entertainment: 'defaults.categories.entertainment',
  Education: 'defaults.categories.education',
  Other: 'defaults.categories.other',
};

export function getDefaultLabel(name: string, t: TFunction): string {
  return name.startsWith('defaults.') ? t(name) : name;
}

export async function ensureDebtProfitCategory(userId: string): Promise<Category> {
  const categories = await db.categories
    .where('userId')
    .equals(userId)
    .filter((category) => !category.deletedAt)
    .toArray();
  const existing = categories.find(
    (category) => category.isSystem && category.name === DEBT_PROFIT_CATEGORY_NAME,
  );
  if (existing) return existing;
  const now = new Date().toISOString();
  const category: Category = {
    id: crypto.randomUUID(),
    userId,
    name: DEBT_PROFIT_CATEGORY_NAME,
    kind: 'income',
    color: '#0ea5e9',
    icon: 'chart',
    isSystem: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.categories.add(category);
  return category;
}

export async function ensureBusinessProfitCategory(
  userId: string,
  kind: 'income' | 'expense' = 'income',
): Promise<Category> {
  const categories = await db.categories
    .where('userId')
    .equals(userId)
    .filter((category) => !category.deletedAt)
    .toArray();
  const existing = categories.find(
    (category) =>
      category.isSystem &&
      category.name ===
        (kind === 'income' ? BUSINESS_PROFIT_CATEGORY_NAME : 'defaults.categories.businessLoss') &&
      category.kind === kind,
  );
  if (existing) return existing;
  const now = new Date().toISOString();
  const category: Category = {
    id: crypto.randomUUID(),
    userId,
    name: kind === 'income' ? BUSINESS_PROFIT_CATEGORY_NAME : 'defaults.categories.businessLoss',
    kind,
    color: kind === 'income' ? '#10b981' : '#f43f5e',
    icon: 'chart',
    isSystem: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.categories.add(category);
  return category;
}

export async function migrateDefaultLabels(userId: string): Promise<void> {
  const now = new Date().toISOString();
  const [wallets, categories] = await Promise.all([
    db.wallets.where('userId').equals(userId).toArray(),
    db.categories.where('userId').equals(userId).toArray(),
  ]);
  await Promise.all([
    ...wallets.map((wallet) => {
      const name = legacyWalletNames[wallet.name];
      return name ? db.wallets.update(wallet.id, { name, updatedAt: now }) : Promise.resolve();
    }),
    ...categories.map((category) => {
      const name = category.isSystem ? legacyCategoryNames[category.name] : undefined;
      return name ? db.categories.update(category.id, { name, updatedAt: now }) : Promise.resolve();
    }),
  ]);
}
