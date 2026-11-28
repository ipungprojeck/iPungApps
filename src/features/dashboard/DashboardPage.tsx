import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Eye,
  EyeOff,
  HandCoins,
  PiggyBank,
  Settings2,
  ShoppingBag,
  Store,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet as WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '@/db';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { DatePicker } from '@/components/ui/DatePicker';
import { Dialog } from '@/components/ui/Dialog';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { FinanceIcon } from '@/features/finance-shared/FinanceVisuals';
import { TransactionEditor } from '@/features/transactions/TransactionEditor';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import {
  calculateWalletBalances,
  isCashflowTransaction,
  isEditableTransaction,
  isPostedTransaction,
} from '@/lib/balances';
import { calculateBudgetSpentMinor, getBudgetDateRange } from '@/lib/budget-service';
import { getCurrencyFractionDigits } from '@/lib/currency';
import { getLocalDateKey } from '@/lib/date-time';
import { getDefaultLabel } from '@/lib/defaults';
import { getDaysUntilDue, getDebtBalance, isDebtOverdue } from '@/lib/debt-calculations';
import {
  buildMonthlyCashflow,
  buildTrend,
  calculateCategoryTotals,
  percentChange,
  sumIncomeExpense,
  type ReportTransaction,
} from '@/lib/report-calculations';
import { getSaleProfitMinor } from '@/lib/business-calculations';
import {
  createTrendBuckets,
  getPreviousRange,
  getTrailingMonthKeys,
  isDateKeyInRange,
  resolvePeriodRange,
  type DateRange,
  type PeriodKey,
} from '@/lib/periods';
import {
  defaultQuickActionIds,
  normalizeQuickActionIds,
  type QuickActionId,
} from '@/lib/quick-actions';
import { updateSettings } from '@/lib/settings-service';
import { useAuthStore } from '@/store/authStore';
import { getAccentDeepSwatch } from '@/lib/theme';
import { cn } from '@/lib/utils';
import type { CurrencyCode, EditableTransactionType } from '@/types';

const CHART_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#0ea5e9', '#8b5cf6', '#14b8a6'];
const INCOME_COLOR = '#10b981';
const EXPENSE_COLOR = '#f43f5e';

function chartColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length] ?? '#6366f1';
}

const quickActionMeta: Record<QuickActionId, { icon: LucideIcon; tone: string }> = {
  income: {
    icon: ArrowDownLeft,
    tone: 'bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300',
  },
  expense: {
    icon: ArrowUpRight,
    tone: 'bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300',
  },
  transfer: {
    icon: ArrowLeftRight,
    tone: 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300',
  },
  sale: {
    icon: ShoppingBag,
    tone: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  },
  debt: {
    icon: HandCoins,
    tone: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  },
  budget: { icon: Target, tone: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300' },
  savings: {
    icon: PiggyBank,
    tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  },
  reports: {
    icon: BarChart3,
    tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  },
};

const quickActionRoutes: Partial<Record<QuickActionId, string>> = {
  sale: '/business',
  debt: '/debts',
  budget: '/planning?tab=budgets',
  savings: '/planning?tab=savings',
  reports: '/reports',
};

function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function greetingKey(hour: number): string {
  if (hour < 11) return 'dashboard.greetingMorning';
  if (hour < 15) return 'dashboard.greetingAfternoon';
  if (hour < 19) return 'dashboard.greetingEvening';
  return 'dashboard.greetingNight';
}

function maskAmount(visible: boolean, content: ReactNode, masked = '••••••') {
  return visible ? content : <span aria-hidden="true">{masked}</span>;
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-48 items-center justify-center rounded-xl border border-dashed border-line text-sm text-content-muted">
      {message}
    </div>
  );
}

function tooltipStyles() {
  return {
    contentStyle: {
      background: 'rgb(var(--color-surface))',
      border: '1px solid rgb(var(--color-line))',
      borderRadius: 12,
      fontSize: 12,
      color: 'rgb(var(--color-content))',
      boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
    },
    labelStyle: { color: 'rgb(var(--color-content-muted))', marginBottom: 4 },
    itemStyle: { color: 'rgb(var(--color-content))' },
  };
}

interface PeriodPillProps {
  value: PeriodKey;
  current: PeriodKey;
  label: string;
  onSelect: (period: PeriodKey) => void;
}

function PeriodPill({ value, current, label, onSelect }: PeriodPillProps) {
  const active = value === current;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSelect(value)}
      className={cn(
        'inline-flex min-h-11 items-center justify-center rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
        active
          ? 'bg-white text-brand-800 shadow-sm dark:bg-slate-800 dark:text-brand-200'
          : 'text-content-muted hover:text-content',
      )}
    >
      {label}
    </button>
  );
}

export default function DashboardPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('navigation.dashboard'));
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const money = useMoney();
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  const patchSettings = useAuthStore((state) => state.patchSettings);

  const userId = user?.id;
  const data = useLiveQuery(async () => {
    if (!userId) return undefined;
    const [wallets, categories, transactions, debts, debtPayments, sales, adjustments, budgets] =
      await Promise.all([
        db.wallets
          .where('userId')
          .equals(userId)
          .filter((wallet) => !wallet.deletedAt)
          .sortBy('sortOrder'),
        db.categories
          .where('userId')
          .equals(userId)
          .filter((category) => !category.deletedAt)
          .toArray(),
        db.transactions.where('userId').equals(userId).toArray(),
        db.debts
          .where('userId')
          .equals(userId)
          .filter((debt) => !debt.deletedAt)
          .toArray(),
        db.debtPayments
          .where('userId')
          .equals(userId)
          .filter((payment) => !payment.deletedAt)
          .toArray(),
        db.businessSales
          .where('userId')
          .equals(userId)
          .filter((sale) => !sale.deletedAt)
          .toArray(),
        db.businessAdjustments
          .where('userId')
          .equals(userId)
          .filter((adjustment) => !adjustment.deletedAt)
          .toArray(),
        db.budgets
          .where('userId')
          .equals(userId)
          .filter((budget) => !budget.deletedAt && !budget.isArchived)
          .toArray(),
      ]);
    return { wallets, categories, transactions, debts, debtPayments, sales, adjustments, budgets };
  }, [userId]);

  const [today] = useState(() => new Date());
  const todayKey = useMemo(() => getLocalDateKey(today), [today]);
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [customStart, setCustomStart] = useState(() =>
    format(new Date(today.getFullYear(), today.getMonth(), 1), 'yyyy-MM-dd'),
  );
  const [customEnd, setCustomEnd] = useState(() => getLocalDateKey(today));
  const [balanceVisible, setBalanceVisible] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('ipungapps-balance-hidden') !== '1';
  });
  const [editorType, setEditorType] = useState<EditableTransactionType | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [draftActions, setDraftActions] = useState<QuickActionId[]>([]);
  const [savingActions, setSavingActions] = useState(false);

  const range = useMemo<DateRange>(
    () =>
      resolvePeriodRange(period, {
        today,
        firstDayOfWeek: settings?.firstDayOfWeek ?? 1,
        customStart,
        customEnd,
      }),
    [customEnd, customStart, period, settings?.firstDayOfWeek, today],
  );

  const digits = getCurrencyFractionDigits(money.displayCurrency);
  const factor = 10 ** digits;
  const toDisplay = useCallback(
    (amountMinor: number, currency: CurrencyCode): number =>
      money.convert(amountMinor, currency) ?? 0,
    [money],
  );

  const transactions = data?.transactions;
  const wallets = data?.wallets;

  const selectEntries = useCallback(
    (targetRange: DateRange): ReportTransaction[] => {
      if (!transactions) return [];
      return transactions
        .filter(
          (transaction) =>
            isPostedTransaction(transaction) &&
            isDateKeyInRange(getLocalDateKey(transaction.occurredAt), targetRange),
        )
        .filter(isCashflowTransaction)
        .map((transaction) => ({
          id: transaction.id,
          date: getLocalDateKey(transaction.occurredAt),
          type: transaction.type,
          amountMinor: toDisplay(transaction.amountMinor, transaction.currency),
          walletId: transaction.walletId,
          ...(transaction.categoryId ? { categoryId: transaction.categoryId } : {}),
        }));
    },
    [toDisplay, transactions],
  );

  const entries = useMemo<ReportTransaction[]>(() => selectEntries(range), [range, selectEntries]);
  const previousEntries = useMemo<ReportTransaction[]>(
    () => selectEntries(getPreviousRange(range)),
    [range, selectEntries],
  );

  const totals = useMemo(() => sumIncomeExpense(entries), [entries]);
  const previousTotals = useMemo(() => sumIncomeExpense(previousEntries), [previousEntries]);
  const previousHasData = previousTotals.transactionCount > 0;

  const netCashflow = totals.netMinor;

  const debtSummary = useMemo(() => {
    if (!data) return { receivableMinor: 0, payableMinor: 0, receivableCount: 0, payableCount: 0 };
    const activeDebts = data.debts.filter((debt) => debt.status === 'active');
    let receivableMinor = 0;
    let payableMinor = 0;
    let receivableCount = 0;
    let payableCount = 0;
    for (const debt of activeDebts) {
      const payments = data.debtPayments.filter((payment) => payment.debtId === debt.id);
      const { outstandingMinor } = getDebtBalance(debt, payments);
      if (outstandingMinor <= 0) continue;
      if (debt.direction === 'receivable') {
        receivableMinor += toDisplay(outstandingMinor, debt.currency);
        receivableCount += 1;
      } else {
        payableMinor += toDisplay(outstandingMinor, debt.currency);
        payableCount += 1;
      }
    }
    return { receivableMinor, payableMinor, receivableCount, payableCount };
  }, [data, toDisplay]);

  const businessProfit = useMemo(() => {
    if (!data) return 0;
    const sales = data.sales.filter((sale) =>
      isDateKeyInRange(getLocalDateKey(sale.soldAt), range),
    );
    return sales.reduce((total, sale) => {
      const adjustments = data.adjustments.filter((adjustment) => adjustment.saleId === sale.id);
      return total + toDisplay(getSaleProfitMinor(sale, adjustments), sale.currency);
    }, 0);
  }, [data, range, toDisplay]);

  const budgetStatus = useMemo(() => {
    if (!data) return [];
    return data.budgets
      .filter((budget) => {
        const budgetRange = getBudgetDateRange(budget);
        return todayKey >= budgetRange.start && todayKey <= budgetRange.end;
      })
      .map((budget) => {
        const spentMinor = calculateBudgetSpentMinor(budget, data.transactions, data.wallets, {
          baseCurrency: money.baseCurrency,
          rates: money.rates,
        });
        const ratio = budget.amountMinor > 0 ? spentMinor / budget.amountMinor : 0;
        return { budget, spentMinor, ratio };
      })
      .sort((a, b) => b.ratio - a.ratio)
      .slice(0, 3);
  }, [data, money.baseCurrency, money.rates, todayKey]);

  const upcoming = useMemo(() => {
    if (!data) return [];
    return data.debts
      .filter((debt) => debt.status === 'active' && !debt.deletedAt && debt.dueDate)
      .map((debt) => {
        const payments = data.debtPayments.filter((payment) => payment.debtId === debt.id);
        const { outstandingMinor } = getDebtBalance(debt, payments);
        return { debt, outstandingMinor };
      })
      .filter(({ debt, outstandingMinor }) => {
        if (outstandingMinor <= 0 || !debt.dueDate) return false;
        return getDaysUntilDue(debt.dueDate, todayKey) <= 7;
      })
      .sort((a, b) => (a.debt.dueDate ?? '').localeCompare(b.debt.dueDate ?? ''))
      .slice(0, 4);
  }, [data, todayKey]);

  const latest = useMemo(() => {
    if (!transactions) return [];
    return transactions
      .filter(
        (transaction) =>
          isPostedTransaction(transaction) &&
          isEditableTransaction(transaction) &&
          transaction.transferLeg !== 'destination',
      )
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 5);
  }, [transactions]);

  const walletBalances = useMemo(() => {
    if (!wallets || !transactions) return [];
    const balances = calculateWalletBalances(wallets, transactions);
    return wallets
      .map((wallet) => ({
        wallet,
        balanceMinor: toDisplay(balances.get(wallet.id) ?? 0, wallet.currency),
      }))
      .sort((a, b) => Math.abs(b.balanceMinor) - Math.abs(a.balanceMinor));
  }, [toDisplay, transactions, wallets]);

  const totalBalanceMinor = walletBalances.reduce((total, item) => total + item.balanceMinor, 0);
  const netWorth = totalBalanceMinor + debtSummary.receivableMinor - debtSummary.payableMinor;

  const trendData = useMemo(() => {
    const buckets = createTrendBuckets(range);
    const points = buildTrend(entries, buckets);
    return points.map((point) => {
      const label =
        point.key.length === 7
          ? new Intl.DateTimeFormat(money.intlLocale, { month: 'short', year: '2-digit' }).format(
              new Date(`${point.key}-01T00:00:00`),
            )
          : new Intl.DateTimeFormat(money.intlLocale, { month: 'short', day: 'numeric' }).format(
              new Date(`${point.key}T00:00:00`),
            );
      return {
        label,
        income: point.incomeMinor / factor,
        expense: point.expenseMinor / factor,
      };
    });
  }, [entries, factor, money.intlLocale, range]);

  const categoryBreakdown = useMemo(() => {
    const categoryTotals = calculateCategoryTotals(entries, 'expense');
    const categoryMap = new Map(
      (data?.categories ?? []).map((category) => [category.id, category]),
    );
    const top = categoryTotals.slice(0, 5).map((item, index) => ({
      key: item.categoryId ?? 'uncategorized',
      name: item.categoryId
        ? getDefaultLabel(
            categoryMap.get(item.categoryId)?.name ?? t('dashboard.charts.uncategorized'),
            t,
          )
        : t('dashboard.charts.uncategorized'),
      color:
        (item.categoryId ? categoryMap.get(item.categoryId)?.color : undefined) ??
        chartColor(index),
      value: item.totalMinor / factor,
      share: item.share,
    }));
    const rest = categoryTotals.slice(5);
    if (rest.length > 0) {
      const restAmount = rest.reduce((total, item) => total + item.totalMinor, 0);
      top.push({
        key: 'other',
        name: t('dashboard.charts.other'),
        color: chartColor(5),
        value: restAmount / factor,
        share: totals.expenseMinor > 0 ? restAmount / totals.expenseMinor : 0,
      });
    }
    return top;
  }, [data?.categories, entries, factor, t, totals.expenseMinor]);

  const cashflowData = useMemo(() => {
    if (!transactions) return [];
    const monthKeys = getTrailingMonthKeys(today, 6);
    const allEntries: ReportTransaction[] = transactions
      .filter((transaction) => isPostedTransaction(transaction))
      .filter(isCashflowTransaction)
      .map((transaction) => ({
        id: transaction.id,
        date: getLocalDateKey(transaction.occurredAt),
        type: transaction.type,
        amountMinor: toDisplay(transaction.amountMinor, transaction.currency),
        walletId: transaction.walletId,
      }));
    return buildMonthlyCashflow(allEntries, monthKeys).map((month) => ({
      label: new Intl.DateTimeFormat(money.intlLocale, { month: 'short' }).format(
        new Date(`${month.key}-01T00:00:00`),
      ),
      income: month.incomeMinor / factor,
      expense: month.expenseMinor / factor,
      net: month.netMinor / factor,
    }));
  }, [factor, money.intlLocale, today, toDisplay, transactions]);

  const walletChart = useMemo(() => {
    const items = walletBalances
      .filter((item) => item.balanceMinor > 0)
      .slice(0, 6)
      .map((item, index) => ({
        key: item.wallet.id,
        name: getDefaultLabel(item.wallet.name, t),
        color: item.wallet.color || chartColor(index),
        value: item.balanceMinor / factor,
      }));
    return items;
  }, [factor, t, walletBalances]);

  const accentColor = getAccentDeepSwatch(settings?.accentColor ?? 'indigo');
  const hour = today.getHours();
  const quickActionIds = normalizeQuickActionIds(settings?.quickActionIds ?? defaultQuickActionIds);

  const toggleBalance = () => {
    setBalanceVisible((current) => {
      const next = !current;
      window.localStorage.setItem('ipungapps-balance-hidden', next ? '1' : '0');
      return next;
    });
  };

  const openCustomize = () => {
    setDraftActions(quickActionIds);
    setCustomizeOpen(true);
  };

  const toggleAction = (id: QuickActionId) => {
    setDraftActions((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  };

  const saveQuickActions = async () => {
    if (!userId || draftActions.length === 0) return;
    setSavingActions(true);
    try {
      await updateSettings(userId, { quickActionIds: draftActions });
      patchSettings({ quickActionIds: draftActions });
      setCustomizeOpen(false);
      toast.success(t('dashboard.quickActions.saved'));
    } catch {
      toast.error(t('settings.saveFailed'));
    } finally {
      setSavingActions(false);
    }
  };

  const runQuickAction = (id: QuickActionId) => {
    const route = quickActionRoutes[id];
    if (route) {
      navigate(route);
      return;
    }
    if (id === 'income' || id === 'expense' || id === 'transfer') {
      setEditorType(id);
    }
  };

  if (!user || !settings) return null;

  const greetingName = user.displayName || user.username;

  if (!data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-4 h-56 w-full rounded-3xl" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-80 w-full rounded-2xl" />
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  const incomeChange = previousHasData
    ? percentChange(totals.incomeMinor, previousTotals.incomeMinor)
    : null;
  const expenseChange = previousHasData
    ? percentChange(totals.expenseMinor, previousTotals.expenseMinor)
    : null;
  const netChange = previousHasData ? percentChange(netCashflow, previousTotals.netMinor) : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <Reveal>
        <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
              {t('dashboard.eyebrow')}
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-content sm:text-4xl">
              {t(greetingKey(hour), { name: greetingName })}
            </h1>
            <p className="mt-2 text-sm text-content-muted">{t('dashboard.greetingSubtitle')}</p>
          </div>
          <div>
            <span className="sr-only">{t('dashboard.periodLabel')}</span>
            <div
              role="group"
              aria-label={t('dashboard.periodLabel')}
              className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-surface-muted p-1"
            >
              {(['today', 'week', 'month', 'year', 'custom'] as const).map((key) => (
                <PeriodPill
                  key={key}
                  value={key}
                  current={period}
                  label={t(`dashboard.periods.${key}`)}
                  onSelect={setPeriod}
                />
              ))}
            </div>
          </div>
        </header>
      </Reveal>

      {period === 'custom' && (
        <Reveal delay={0.04}>
          <div className="mt-4 grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2 lg:max-w-xl">
            <DatePicker
              id="dashboard-custom-start"
              label={t('dashboard.customStart')}
              value={customStart}
              max={customEnd}
              onChange={(event) => setCustomStart(event.target.value)}
            />
            <DatePicker
              id="dashboard-custom-end"
              label={t('dashboard.customEnd')}
              value={customEnd}
              min={customStart}
              onChange={(event) => setCustomEnd(event.target.value)}
            />
          </div>
        </Reveal>
      )}

      <Reveal delay={0.08}>
        <section
          className="relative isolate mt-6 overflow-hidden rounded-3xl p-6 text-white shadow-elevated sm:p-8"
          style={{ background: `linear-gradient(135deg, ${accentColor} 0%, #0f172a 130%)` }}
        >
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-medium text-white/85">
                <WalletIcon className="h-4 w-4" aria-hidden="true" />
                {t('dashboard.totalBalance')}
                <button
                  type="button"
                  onClick={toggleBalance}
                  aria-pressed={!balanceVisible}
                  aria-label={
                    balanceVisible ? t('dashboard.hideBalance') : t('dashboard.showBalance')
                  }
                  className="ml-1 inline-flex h-11 w-11 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  {balanceVisible ? (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p
                className="mt-3 text-4xl font-bold tabular-nums tracking-tight xl:text-5xl"
                aria-live="polite"
              >
                {maskAmount(
                  balanceVisible,
                  <Money amountMinor={totalBalanceMinor} animate={!reduceMotion} />,
                  '••••••••',
                )}
              </p>
              <p className="mt-2 text-sm text-white/80">{t('dashboard.totalBalanceHint')}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/85">
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                  {t('dashboard.income')}
                </div>
                <p className="mt-2 text-lg font-bold tabular-nums sm:text-xl">
                  {maskAmount(
                    balanceVisible,
                    <Money amountMinor={totals.incomeMinor} animate={!reduceMotion} />,
                  )}
                </p>
                {period !== 'custom' && (
                  <p className="mt-1 text-xs text-white/80">
                    {incomeChange == null
                      ? t('dashboard.noComparison')
                      : `${incomeChange >= 0 ? '+' : ''}${money.formatNumber(incomeChange, 1)}% ${t('dashboard.vsPrevious')}`}
                  </p>
                )}
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/85">
                  <TrendingDown className="h-4 w-4" aria-hidden="true" />
                  {t('dashboard.expense')}
                </div>
                <p className="mt-2 text-lg font-bold tabular-nums sm:text-xl">
                  {maskAmount(
                    balanceVisible,
                    <Money amountMinor={totals.expenseMinor} animate={!reduceMotion} />,
                  )}
                </p>
                {period !== 'custom' && (
                  <p className="mt-1 text-xs text-white/80">
                    {expenseChange == null
                      ? t('dashboard.noComparison')
                      : `${expenseChange >= 0 ? '+' : ''}${money.formatNumber(expenseChange, 1)}% ${t('dashboard.vsPrevious')}`}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      </Reveal>

      <section
        className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        aria-label={t('dashboard.eyebrow')}
      >
        <Reveal delay={0.12}>
          <Card className="h-full">
            <CardContent className="flex h-full flex-col gap-3 p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                  <PiggyBank className="h-5 w-5" aria-hidden="true" />
                </span>
                {period !== 'custom' &&
                  (netChange != null ? (
                    <Badge variant={netChange >= 0 ? 'success' : 'danger'} size="sm">
                      {netChange >= 0 ? '+' : ''}
                      {money.formatNumber(netChange, 1)}%
                    </Badge>
                  ) : (
                    <span className="text-sm font-semibold text-content-muted" aria-hidden="true">
                      –
                    </span>
                  ))}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                  {t('dashboard.cards.netCashflow')}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-content">
                  {maskAmount(
                    balanceVisible,
                    <Money amountMinor={netCashflow} animate={!reduceMotion} />,
                  )}
                </p>
                <p className="mt-1 text-xs text-content-muted">
                  {t('dashboard.cards.netCashflowHint')}
                </p>
              </div>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.14}>
          <Card className="h-full">
            <CardContent className="flex h-full flex-col gap-3 p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                <WalletIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                  {t('dashboard.cards.netWorth')}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-content">
                  {maskAmount(
                    balanceVisible,
                    <Money amountMinor={netWorth} animate={!reduceMotion} />,
                  )}
                </p>
                <p className="mt-1 text-xs text-content-muted">
                  {t('dashboard.cards.netWorthHint')}
                </p>
              </div>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.16}>
          <Card className="h-full">
            <CardContent className="flex h-full flex-col gap-3 p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300">
                <HandCoins className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                  {t('dashboard.cards.receivables')}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-content">
                  <Money amountMinor={debtSummary.receivableMinor} animate={!reduceMotion} />
                </p>
                <p className="mt-1 text-xs text-content-muted">
                  {t('dashboard.cards.receivablesHint', { count: debtSummary.receivableCount })}
                </p>
              </div>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.2}>
          <Card className="h-full">
            <CardContent className="flex h-full flex-col gap-3 p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300">
                <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                  {t('dashboard.cards.payables')}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-content">
                  <Money amountMinor={debtSummary.payableMinor} animate={!reduceMotion} />
                </p>
                <p className="mt-1 text-xs text-content-muted">
                  {t('dashboard.cards.payablesHint', { count: debtSummary.payableCount })}
                </p>
              </div>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.24}>
          <Card className="h-full">
            <CardContent className="flex h-full flex-col gap-3 p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                <Store className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                  {t('dashboard.cards.businessProfit')}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-content">
                  <Money amountMinor={businessProfit} animate={!reduceMotion} />
                </p>
                <p className="mt-1 text-xs text-content-muted">
                  {t('dashboard.cards.businessProfitHint')}
                </p>
              </div>
            </CardContent>
          </Card>
        </Reveal>
      </section>

      <Reveal delay={0.28}>
        <Card className="mt-6">
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle>{t('dashboard.quickActions.title')}</CardTitle>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Settings2 className="h-4 w-4" aria-hidden="true" />}
              onClick={openCustomize}
            >
              {t('dashboard.quickActions.customize')}
            </Button>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {quickActionIds.map((id) => {
                const meta = quickActionMeta[id];
                const Icon = meta.icon;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => runQuickAction(id)}
                    className="group flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:hover:border-brand-700"
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        meta.tone,
                      )}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 text-sm font-semibold text-content">
                      {t(`dashboard.quickActions.${id}`)}
                    </span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </Reveal>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Reveal delay={0.3}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('dashboard.charts.trendTitle')}</CardTitle>
              <p className="text-sm text-content-muted">{t('dashboard.charts.trendHint')}</p>
            </CardHeader>
            <CardContent>
              {trendData.length === 0 ? (
                <ChartEmpty message={t('dashboard.charts.empty')} />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="dashboard-income" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={INCOME_COLOR} stopOpacity={0.25} />
                          <stop offset="95%" stopColor={INCOME_COLOR} stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="dashboard-expense" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={EXPENSE_COLOR} stopOpacity={0.22} />
                          <stop offset="95%" stopColor={EXPENSE_COLOR} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgb(var(--color-line))"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: 'rgb(var(--color-content-muted))', fontSize: 11 }}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={52}
                        tick={{ fill: 'rgb(var(--color-content-muted))', fontSize: 11 }}
                        tickFormatter={(value: number) =>
                          new Intl.NumberFormat(money.intlLocale, {
                            notation: 'compact',
                            maximumFractionDigits: 1,
                          }).format(value)
                        }
                      />
                      <Tooltip
                        {...tooltipStyles()}
                        formatter={(value, name) => [
                          money.format(Math.round(Number(value) * factor), money.displayCurrency),
                          name === 'income'
                            ? t('dashboard.charts.income')
                            : t('dashboard.charts.expense'),
                        ]}
                      />
                      <Area
                        type="monotone"
                        dataKey="income"
                        stroke={INCOME_COLOR}
                        strokeWidth={2.5}
                        fill="url(#dashboard-income)"
                        isAnimationActive={!reduceMotion}
                      />
                      <Area
                        type="monotone"
                        dataKey="expense"
                        stroke={EXPENSE_COLOR}
                        strokeWidth={2.5}
                        fill="url(#dashboard-expense)"
                        isAnimationActive={!reduceMotion}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.34}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('dashboard.charts.categoryTitle')}</CardTitle>
              <p className="text-sm text-content-muted">{t('dashboard.charts.categoryHint')}</p>
            </CardHeader>
            <CardContent>
              {categoryBreakdown.length === 0 ? (
                <ChartEmpty message={t('dashboard.charts.empty')} />
              ) : (
                <div className="flex h-64 flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="h-40 sm:h-full sm:flex-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryBreakdown}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="60%"
                          outerRadius="88%"
                          paddingAngle={2}
                          stroke="none"
                          isAnimationActive={!reduceMotion}
                        >
                          {categoryBreakdown.map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          {...tooltipStyles()}
                          formatter={(value, name) => [
                            money.format(Math.round(Number(value) * factor), money.displayCurrency),
                            String(name),
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="flex-1 space-y-1.5 text-xs">
                    {categoryBreakdown.map((entry) => (
                      <li key={entry.key} className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.color }}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate text-content-muted">
                          {entry.name}
                        </span>
                        <span className="font-semibold tabular-nums text-content">
                          {money.formatNumber(entry.share * 100, 0)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Reveal delay={0.36}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('dashboard.charts.cashflowTitle')}</CardTitle>
              <p className="text-sm text-content-muted">{t('dashboard.charts.cashflowHint')}</p>
            </CardHeader>
            <CardContent>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={cashflowData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgb(var(--color-line))"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'rgb(var(--color-content-muted))', fontSize: 11 }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={52}
                      tick={{ fill: 'rgb(var(--color-content-muted))', fontSize: 11 }}
                      tickFormatter={(value: number) =>
                        new Intl.NumberFormat(money.intlLocale, {
                          notation: 'compact',
                          maximumFractionDigits: 1,
                        }).format(value)
                      }
                    />
                    <Tooltip
                      {...tooltipStyles()}
                      formatter={(value, name) => [
                        money.format(Math.round(Number(value) * factor), money.displayCurrency),
                        name === 'income'
                          ? t('dashboard.charts.income')
                          : name === 'expense'
                            ? t('dashboard.charts.expense')
                            : t('dashboard.charts.net'),
                      ]}
                    />
                    <Bar
                      dataKey="income"
                      fill={INCOME_COLOR}
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!reduceMotion}
                    />
                    <Bar
                      dataKey="expense"
                      fill={EXPENSE_COLOR}
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!reduceMotion}
                    />
                    <Line
                      type="monotone"
                      dataKey="net"
                      stroke={accentColor}
                      strokeWidth={2.5}
                      dot={false}
                      isAnimationActive={!reduceMotion}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.4}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{t('dashboard.charts.walletTitle')}</CardTitle>
              <p className="text-sm text-content-muted">{t('dashboard.charts.walletHint')}</p>
            </CardHeader>
            <CardContent>
              {walletChart.length === 0 ? (
                <ChartEmpty message={t('dashboard.charts.empty')} />
              ) : (
                <div className="flex h-60 flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="h-40 sm:h-full sm:flex-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={walletChart}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="60%"
                          outerRadius="88%"
                          paddingAngle={2}
                          stroke="none"
                          isAnimationActive={!reduceMotion}
                        >
                          {walletChart.map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          {...tooltipStyles()}
                          formatter={(value, name) => [
                            money.format(Math.round(Number(value) * factor), money.displayCurrency),
                            String(name),
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="flex-1 space-y-1.5 text-xs">
                    {walletChart.map((entry) => (
                      <li key={entry.key} className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.color }}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate text-content-muted">
                          {entry.name}
                        </span>
                        <span className="font-semibold tabular-nums text-content">
                          {money.format(Math.round(entry.value * factor), money.displayCurrency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Reveal delay={0.42}>
          <Card className="h-full">
            <CardHeader className="flex-row items-center justify-between gap-2">
              <CardTitle>{t('dashboard.cards.budgetStatus')}</CardTitle>
              <Link
                to="/planning?tab=budgets"
                className="text-xs font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300"
              >
                {t('dashboard.budget.viewAll')}
              </Link>
            </CardHeader>
            <CardContent className="space-y-4">
              {budgetStatus.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-3 py-8 text-center text-sm text-content-muted">
                  {t('dashboard.budget.empty')}
                </p>
              ) : (
                budgetStatus.map(({ budget, ratio }) => {
                  const percent = Math.round(ratio * 100);
                  const near = ratio >= 0.85 && ratio < 1;
                  const over = ratio >= 1;
                  return (
                    <div key={budget.id}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate font-medium text-content">
                          {budget.name}
                        </span>
                        <Badge variant={over ? 'danger' : near ? 'warning' : 'neutral'} size="sm">
                          {t('dashboard.budget.spent', { percent })}
                        </Badge>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            over ? 'bg-expense-500' : near ? 'bg-warning-500' : 'bg-income-500',
                          )}
                          style={{ width: `${Math.min(100, Math.max(2, percent))}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-content-muted">
                        {over
                          ? t('dashboard.budget.over')
                          : near
                            ? t('dashboard.budget.near')
                            : null}
                      </p>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.46}>
          <Card className="h-full">
            <CardHeader className="flex-row items-center justify-between gap-2">
              <CardTitle>{t('dashboard.cards.upcoming')}</CardTitle>
              <Link
                to="/debts"
                className="text-xs font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300"
              >
                {t('dashboard.upcoming.viewAll')}
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {upcoming.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-3 py-8 text-center text-sm text-content-muted">
                  {t('dashboard.upcoming.empty')}
                </p>
              ) : (
                upcoming.map(({ debt, outstandingMinor }) => {
                  const days = getDaysUntilDue(debt.dueDate ?? todayKey, todayKey);
                  const overdue = isDebtOverdue(debt, todayKey);
                  return (
                    <div key={debt.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-content">
                          {debt.counterpartyName}
                        </p>
                        <p className="text-xs text-content-muted">
                          {debt.direction === 'receivable'
                            ? t('dashboard.upcoming.receivable')
                            : t('dashboard.upcoming.payable')}
                          {' · '}
                          {debt.dueDate ? money.formatDate(debt.dueDate) : '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums text-content">
                          <Money
                            amountMinor={outstandingMinor}
                            currency={debt.currency}
                            animate={false}
                          />
                        </p>
                        <Badge
                          variant={overdue ? 'danger' : days <= 3 ? 'warning' : 'neutral'}
                          size="sm"
                        >
                          {overdue
                            ? t('dashboard.upcoming.overdue', { count: Math.abs(days) })
                            : days === 0
                              ? t('dashboard.upcoming.dueToday')
                              : t('dashboard.upcoming.inDays', { count: days })}
                        </Badge>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.5}>
          <Card className="h-full">
            <CardHeader className="flex-row items-center justify-between gap-2">
              <CardTitle>{t('dashboard.cards.latest')}</CardTitle>
              <Link
                to="/transactions"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300"
              >
                {t('dashboard.latest.viewAll')}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>
            <CardContent>
              {latest.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-3 py-8 text-center text-sm text-content-muted">
                  {t('dashboard.latest.empty')}
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {latest.map((transaction) => {
                    const category = data.categories.find(
                      (item) => item.id === transaction.categoryId,
                    );
                    const isIncome = transaction.type === 'income';
                    const isExpense = transaction.type === 'expense';
                    return (
                      <li
                        key={transaction.id}
                        className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        {category ? (
                          <FinanceIcon
                            name={category.icon}
                            color={category.color}
                            className="h-9 w-9"
                          />
                        ) : (
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted text-content-muted">
                            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-content">
                            {category
                              ? getDefaultLabel(category.name, t)
                              : (transaction.note ?? t(`dashboard.latest.${transaction.type}`))}
                          </p>
                          <p className="text-xs text-content-muted">
                            {money.formatDate(transaction.occurredAt)}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 text-sm font-semibold tabular-nums',
                            isIncome
                              ? 'text-income-700 dark:text-income-400'
                              : isExpense
                                ? 'text-expense-700 dark:text-expense-400'
                                : 'text-content-muted',
                          )}
                        >
                          <Money
                            amountMinor={
                              isExpense
                                ? -Math.abs(transaction.amountMinor)
                                : transaction.amountMinor
                            }
                            currency={transaction.currency}
                            animate={false}
                            showPositiveSign={isIncome}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>

      <Dialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title={t('dashboard.quickActions.customizeTitle')}
        description={t('dashboard.quickActions.customizeDescription')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCustomizeOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => void saveQuickActions()}
              loading={savingActions}
              disabled={draftActions.length === 0}
            >
              {t('dashboard.quickActions.save')}
            </Button>
          </div>
        }
      >
        <div className="space-y-2">
          {(Object.keys(quickActionMeta) as QuickActionId[]).map((id) => (
            <div key={id} className="rounded-2xl border border-line p-3">
              <Switch
                checked={draftActions.includes(id)}
                onCheckedChange={() => toggleAction(id)}
                label={t(`dashboard.quickActions.${id}`)}
              />
            </div>
          ))}
          {draftActions.length === 0 && (
            <p className="text-xs text-expense-700 dark:text-expense-400">
              {t('dashboard.quickActions.empty')}
            </p>
          )}
        </div>
      </Dialog>

      {editorType && (
        <TransactionEditor open onClose={() => setEditorType(null)} initialType={editorType} />
      )}
    </div>
  );
}
