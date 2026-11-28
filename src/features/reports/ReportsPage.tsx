import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import {
  BarChart3,
  FileDown,
  FileSpreadsheet,
  FileText,
  HandCoins,
  Percent,
  Printer,
  Store,
  TrendingDown,
  TrendingUp,
  Wallet as WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { db } from '@/db';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { DatePicker } from '@/components/ui/DatePicker';
import { Money } from '@/components/ui/Money';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tabs, type TabItem } from '@/components/ui/Tabs';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import { isCashflowTransaction, isPostedTransaction } from '@/lib/balances';
import {
  getSaleDisplayPaymentStatus,
  getSaleProfitMinor,
  getSaleRealizedProfitMinor,
} from '@/lib/business-calculations';
import { getLocalDateKey } from '@/lib/date-time';
import { getDefaultLabel } from '@/lib/defaults';
import {
  getDebtBalance,
  getDebtDisplayStatus,
  getDebtExpectedProfitMinor,
  getDebtRealizedProfitMinor,
} from '@/lib/debt-calculations';
import {
  buildMonthlyCashflow,
  calculateCategoryTotals,
  percentChange,
  sumIncomeExpense,
  type ReportTransaction,
} from '@/lib/report-calculations';
import {
  downloadReportCsv,
  downloadReportPdf,
  downloadReportXlsx,
  type ReportExportModel,
} from '@/lib/report-export';
import {
  createMonthlyBuckets,
  getPreviousRange,
  isDateKeyInRange,
  resolvePeriodRange,
  type DateRange,
  type PeriodKey,
} from '@/lib/periods';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

type ReportTab = 'summary' | 'cashflow' | 'categories' | 'debts' | 'business';
type ExportKind = 'csv' | 'xlsx' | 'pdf';
type CategoryKind = 'expense' | 'income';

const periodOrder: readonly PeriodKey[] = ['today', 'week', 'month', 'year', 'custom'];

function PeriodPill({
  value,
  current,
  label,
  onSelect,
}: {
  value: PeriodKey;
  current: PeriodKey;
  label: string;
  onSelect: (period: PeriodKey) => void;
}) {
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

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  delta,
  tone = 'brand',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon: LucideIcon;
  delta?: ReactNode;
  tone?: 'brand' | 'income' | 'expense' | 'amber';
}) {
  const toneClasses = {
    brand: 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300',
    income: 'bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300',
    expense: 'bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  } as const;
  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-xl',
              toneClasses[tone],
            )}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          {delta}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
            {label}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-content">{value}</p>
          {hint && <p className="mt-1 text-xs text-content-muted">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function DeltaBadge({
  current,
  previous,
  positiveIsGood = true,
}: {
  current: number;
  previous: number;
  positiveIsGood?: boolean;
}) {
  const { t } = useTranslation();
  if (current === 0 && previous === 0) {
    return <span className="text-xs text-content-muted">{t('reports.comparison.noData')}</span>;
  }
  const change = percentChange(current, previous);
  if (change == null) {
    return <span className="text-xs text-content-muted">{t('reports.comparison.noData')}</span>;
  }
  if (change === 0) {
    return (
      <Badge variant="neutral" size="sm">
        {t('reports.comparison.same')}
      </Badge>
    );
  }
  const positive = change > 0;
  const good = positiveIsGood ? positive : !positive;
  return (
    <Badge variant={good ? 'success' : 'danger'} size="sm">
      {t(positive ? 'reports.comparison.increase' : 'reports.comparison.decrease', {
        value: Math.abs(change),
      })}
    </Badge>
  );
}

function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-content-muted">
      {children}
    </p>
  );
}

export default function ReportsPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('navigation.reports'));
  const money = useMoney();
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  const userId = user?.id;

  const data = useLiveQuery(async () => {
    if (!userId) return undefined;
    const [wallets, categories, transactions, debts, debtPayments, sales, adjustments, items] =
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
          .sortBy('sortOrder'),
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
        db.businessItems
          .where('userId')
          .equals(userId)
          .filter((item) => !item.deletedAt)
          .toArray(),
      ]);
    return { wallets, categories, transactions, debts, debtPayments, sales, adjustments, items };
  }, [userId]);

  const [today] = useState(() => new Date());
  const todayKey = useMemo(() => getLocalDateKey(today), [today]);
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [customStart, setCustomStart] = useState(() =>
    format(new Date(today.getFullYear(), today.getMonth(), 1), 'yyyy-MM-dd'),
  );
  const [customEnd, setCustomEnd] = useState(() => getLocalDateKey(today));
  const [walletId, setWalletId] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [activeTab, setActiveTab] = useState<ReportTab>('summary');
  const [categoryKind, setCategoryKind] = useState<CategoryKind>('expense');
  const [exporting, setExporting] = useState<ExportKind | null>(null);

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

  const toDisplay = useCallback(
    (amountMinor: number, currency: CurrencyCode): number =>
      money.convert(amountMinor, currency) ?? 0,
    [money],
  );

  const selectEntries = useCallback(
    (targetRange: DateRange): ReportTransaction[] => {
      if (!data) return [];
      return data.transactions
        .filter(
          (transaction) =>
            isPostedTransaction(transaction) &&
            isDateKeyInRange(getLocalDateKey(transaction.occurredAt), targetRange) &&
            (walletId === 'all' || transaction.walletId === walletId) &&
            (categoryId === 'all' || transaction.categoryId === categoryId),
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
    [categoryId, data, toDisplay, walletId],
  );

  const entries = useMemo(() => selectEntries(range), [range, selectEntries]);
  const previousEntries = useMemo(
    () => selectEntries(getPreviousRange(range)),
    [range, selectEntries],
  );
  const totals = useMemo(() => sumIncomeExpense(entries), [entries]);
  const previousTotals = useMemo(() => sumIncomeExpense(previousEntries), [previousEntries]);

  const debtRows = useMemo(() => {
    if (!data) return [];
    return data.debts
      .filter(
        (debt) => debt.status === 'active' && (walletId === 'all' || debt.walletId === walletId),
      )
      .map((debt) => {
        const payments = data.debtPayments.filter((payment) => payment.debtId === debt.id);
        const balance = getDebtBalance(debt, payments);
        return {
          debt,
          balance,
          expectedMinor: toDisplay(getDebtExpectedProfitMinor(debt), debt.currency),
          realizedMinor: toDisplay(getDebtRealizedProfitMinor(debt, payments), debt.currency),
          status: getDebtDisplayStatus(debt, payments, todayKey),
        };
      })
      .sort((a, b) => b.balance.outstandingMinor - a.balance.outstandingMinor);
  }, [data, todayKey, toDisplay, walletId]);

  const debtTotals = useMemo(() => {
    const totalsByCurrency = { outstanding: 0, paid: 0, expected: 0, realized: 0 };
    for (const row of debtRows) {
      totalsByCurrency.outstanding += toDisplay(row.balance.outstandingMinor, row.debt.currency);
      totalsByCurrency.paid += toDisplay(row.balance.paidMinor, row.debt.currency);
      totalsByCurrency.expected += row.expectedMinor;
      totalsByCurrency.realized += row.realizedMinor;
    }
    return totalsByCurrency;
  }, [debtRows, toDisplay]);

  const buildDebtMarkup = useCallback(
    (targetRange: DateRange): number => {
      if (!data) return 0;
      const linkedDebtIds = new Set(
        data.sales.map((sale) => sale.debtId).filter((debtId): debtId is string => Boolean(debtId)),
      );
      let total = 0;
      for (const debt of data.debts) {
        if (debt.direction !== 'receivable') continue;
        if (linkedDebtIds.has(debt.id)) continue;
        if (walletId !== 'all' && debt.walletId !== walletId) continue;
        const expected = getDebtExpectedProfitMinor(debt);
        if (expected === 0 || debt.originalAmountMinor <= 0) continue;
        const payments = data.debtPayments.filter(
          (payment) =>
            payment.debtId === debt.id &&
            isDateKeyInRange(getLocalDateKey(payment.paidAt), targetRange),
        );
        const paid = payments.reduce((sum, payment) => sum + payment.amountMinor, 0);
        total += toDisplay(Math.round((expected * paid) / debt.originalAmountMinor), debt.currency);
      }
      return total;
    },
    [data, toDisplay, walletId],
  );

  const debtMarkup = useMemo(() => buildDebtMarkup(range), [buildDebtMarkup, range]);
  const previousDebtMarkup = useMemo(
    () => buildDebtMarkup(getPreviousRange(range)),
    [buildDebtMarkup, range],
  );

  const salesRows = useMemo(() => {
    if (!data) return [];
    const itemMap = new Map(data.items.map((item) => [item.id, item]));
    const debtPaidByDebt = new Map<string, number>();
    for (const payment of data.debtPayments) {
      if (!payment.debtId) continue;
      debtPaidByDebt.set(
        payment.debtId,
        (debtPaidByDebt.get(payment.debtId) ?? 0) + payment.amountMinor,
      );
    }
    return data.sales
      .filter(
        (sale) =>
          isDateKeyInRange(getLocalDateKey(sale.soldAt), range) &&
          (walletId === 'all' || sale.walletId === walletId),
      )
      .map((sale) => {
        const adjustments = data.adjustments.filter((adjustment) => adjustment.saleId === sale.id);
        const debtPaid = sale.debtId ? (debtPaidByDebt.get(sale.debtId) ?? 0) : 0;
        return {
          sale,
          itemName: itemMap.get(sale.businessItemId)?.name ?? '—',
          profitMinor: getSaleProfitMinor(sale, adjustments),
          realizedMinor: getSaleRealizedProfitMinor(sale, adjustments, debtPaid),
          paymentStatus: getSaleDisplayPaymentStatus(sale, debtPaid),
        };
      })
      .sort((a, b) => b.sale.soldAt.localeCompare(a.sale.soldAt));
  }, [data, range, walletId]);

  const businessTotals = useMemo(() => {
    let revenueMinor = 0;
    let profitMinor = 0;
    let realizedMinor = 0;
    for (const row of salesRows) {
      revenueMinor += toDisplay(row.sale.salePriceMinor, row.sale.currency);
      profitMinor += toDisplay(row.profitMinor, row.sale.currency);
      realizedMinor += toDisplay(row.realizedMinor, row.sale.currency);
    }
    return { revenueMinor, profitMinor, realizedMinor };
  }, [salesRows, toDisplay]);

  const previousBusinessProfit = useMemo(() => {
    if (!data) return 0;
    const previousRange = getPreviousRange(range);
    return data.sales
      .filter(
        (sale) =>
          isDateKeyInRange(getLocalDateKey(sale.soldAt), previousRange) &&
          (walletId === 'all' || sale.walletId === walletId),
      )
      .reduce((total, sale) => {
        const adjustments = data.adjustments.filter((adjustment) => adjustment.saleId === sale.id);
        return total + toDisplay(getSaleProfitMinor(sale, adjustments), sale.currency);
      }, 0);
  }, [data, range, toDisplay, walletId]);

  const categoryTotals = useMemo(
    () => calculateCategoryTotals(entries, categoryKind),
    [categoryKind, entries],
  );
  const categoryMap = useMemo(
    () => new Map((data?.categories ?? []).map((category) => [category.id, category])),
    [data?.categories],
  );

  const cashflowMonths = useMemo(() => {
    const keys = createMonthlyBuckets(range).map((bucket) => bucket.key);
    return buildMonthlyCashflow(entries, keys).map((month) => ({
      ...month,
      label: new Intl.DateTimeFormat(money.intlLocale, {
        month: 'short',
        year: 'numeric',
      }).format(new Date(`${month.key}-01T00:00:00`)),
    }));
  }, [entries, money.intlLocale, range]);

  const totalProfit = businessTotals.profitMinor + debtMarkup;
  const previousTotalProfit = previousBusinessProfit + previousDebtMarkup;
  const margin = totals.incomeMinor > 0 ? (totals.netMinor / totals.incomeMinor) * 100 : null;

  const walletLabel =
    walletId === 'all'
      ? t('reports.filters.allWallets')
      : (() => {
          const wallet = data?.wallets.find((item) => item.id === walletId);
          return wallet ? getDefaultLabel(wallet.name, t) : t('reports.filters.allWallets');
        })();
  const categoryLabel =
    categoryId === 'all'
      ? t('reports.filters.allCategories')
      : (() => {
          const category = data?.categories.find((item) => item.id === categoryId);
          return category ? getDefaultLabel(category.name, t) : t('reports.filters.allCategories');
        })();

  const periodLabel = `${money.formatDate(range.start)} – ${money.formatDate(range.end)}`;
  const generatedLabel = t('reports.print.generated', { date: money.formatDate(new Date()) });

  const reportModel = useMemo<ReportExportModel>(() => {
    const moneyText = (amountMinor: number) => money.format(amountMinor, money.displayCurrency);
    const filters = [
      walletId === 'all' ? null : walletLabel,
      categoryId === 'all' ? null : categoryLabel,
    ].filter((value): value is string => Boolean(value));
    return {
      fileName: `ipungapps-report-${range.start}-${range.end}`,
      title: t('reports.print.title'),
      subtitle: filters.length > 0 ? `${periodLabel} · ${filters.join(' · ')}` : periodLabel,
      generatedLabel,
      summary: [
        {
          label: t('reports.summary.businessProfit'),
          value: moneyText(businessTotals.profitMinor),
        },
        { label: t('reports.summary.debtProfit'), value: moneyText(debtMarkup) },
        { label: t('reports.summary.totalProfit'), value: moneyText(totalProfit) },
        { label: t('reports.summary.income'), value: moneyText(totals.incomeMinor) },
        { label: t('reports.summary.expense'), value: moneyText(totals.expenseMinor) },
        { label: t('reports.summary.netCashflow'), value: moneyText(totals.netMinor) },
        {
          label: t('reports.summary.margin'),
          value: margin == null ? '—' : `${money.formatNumber(margin, 1)}%`,
        },
      ],
      sections: [
        {
          title: t('reports.cashflow.title'),
          columns: [t('reports.table.metric'), t('reports.table.amount')],
          rows: [
            [t('reports.cashflow.income'), moneyText(totals.incomeMinor)],
            [t('reports.cashflow.expense'), moneyText(totals.expenseMinor)],
            [t('reports.cashflow.net'), moneyText(totals.netMinor)],
          ],
        },
        {
          title: t('reports.categories.title'),
          columns: [
            t('reports.table.type'),
            t('reports.table.category'),
            t('reports.table.amount'),
            t('reports.categories.share'),
          ],
          rows: [
            ...calculateCategoryTotals(entries, 'expense').map((item) => [
              t('reports.categories.expenseTab'),
              item.categoryId
                ? getDefaultLabel(
                    categoryMap.get(item.categoryId)?.name ?? t('reports.categories.uncategorized'),
                    t,
                  )
                : t('reports.categories.uncategorized'),
              moneyText(item.totalMinor),
              `${money.formatNumber(item.share * 100, 1)}%`,
            ]),
            ...calculateCategoryTotals(entries, 'income').map((item) => [
              t('reports.categories.incomeTab'),
              item.categoryId
                ? getDefaultLabel(
                    categoryMap.get(item.categoryId)?.name ?? t('reports.categories.uncategorized'),
                    t,
                  )
                : t('reports.categories.uncategorized'),
              moneyText(item.totalMinor),
              `${money.formatNumber(item.share * 100, 1)}%`,
            ]),
          ],
        },
        {
          title: t('reports.debts.title'),
          columns: [
            t('reports.debts.person'),
            t('reports.debts.direction'),
            t('reports.debts.outstanding'),
            t('reports.debts.collected'),
            t('reports.debts.expectedProfit'),
            t('reports.debts.realizedProfit'),
            t('reports.debts.dueDate'),
            t('reports.debts.status'),
          ],
          rows: debtRows.map((row) => [
            row.debt.counterpartyName,
            row.debt.direction === 'receivable'
              ? t('reports.debts.receivableShort')
              : t('reports.debts.payableShort'),
            moneyText(toDisplay(row.balance.outstandingMinor, row.debt.currency)),
            moneyText(toDisplay(row.balance.paidMinor, row.debt.currency)),
            moneyText(row.expectedMinor),
            moneyText(row.realizedMinor),
            row.debt.dueDate ? money.formatDate(row.debt.dueDate) : '—',
            t(`debts.statuses.${row.status}`),
          ]),
        },
        {
          title: t('reports.business.title'),
          columns: [
            t('reports.business.date'),
            t('reports.business.buyer'),
            t('reports.business.item'),
            t('reports.business.salePrice'),
            t('reports.business.profit'),
            t('reports.business.realized'),
          ],
          rows: salesRows.map((row) => [
            money.formatDate(row.sale.soldAt),
            row.sale.buyerName,
            row.itemName,
            moneyText(toDisplay(row.sale.salePriceMinor, row.sale.currency)),
            moneyText(toDisplay(row.profitMinor, row.sale.currency)),
            moneyText(toDisplay(row.realizedMinor, row.sale.currency)),
          ]),
        },
      ],
    };
  }, [
    businessTotals.profitMinor,
    categoryId,
    categoryLabel,
    categoryMap,
    debtMarkup,
    debtRows,
    entries,
    generatedLabel,
    margin,
    money,
    periodLabel,
    range.end,
    range.start,
    salesRows,
    t,
    toDisplay,
    totalProfit,
    totals.expenseMinor,
    totals.incomeMinor,
    totals.netMinor,
    walletId,
    walletLabel,
  ]);

  const runExport = async (kind: ExportKind) => {
    setExporting(kind);
    try {
      const success =
        kind === 'csv'
          ? downloadReportCsv(reportModel)
          : kind === 'xlsx'
            ? await downloadReportXlsx(reportModel)
            : await downloadReportPdf(reportModel);
      if (!success) throw new Error('export_failed');
      toast.success(t('reports.export.success'));
    } catch {
      toast.error(t('reports.export.failed'));
    } finally {
      setExporting(null);
    }
  };

  if (!user || !settings) return null;

  if (!data) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="mt-6 h-28 w-full rounded-2xl" />
        <Skeleton className="mt-6 h-96 w-full rounded-2xl" />
      </div>
    );
  }

  const walletOptions = [
    { value: 'all', label: t('reports.filters.allWallets') },
    ...data.wallets.map((wallet) => ({
      value: wallet.id,
      label: getDefaultLabel(wallet.name, t),
    })),
  ];
  const categoryOptions = [
    { value: 'all', label: t('reports.filters.allCategories') },
    ...data.categories.map((category) => ({
      value: category.id,
      label: getDefaultLabel(category.name, t),
    })),
  ];

  const deltaFor = (current: number, previous: number, positiveIsGood = true) => (
    <DeltaBadge current={current} previous={previous} positiveIsGood={positiveIsGood} />
  );

  const tabItems: TabItem<ReportTab>[] = [
    {
      value: 'summary',
      label: t('reports.tabs.summary'),
      icon: BarChart3,
      content: (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t('reports.summary.totalProfit')}
              value={<Money amountMinor={totalProfit} animate={false} />}
              hint={t('reports.comparison.previous')}
              icon={TrendingUp}
              delta={deltaFor(totalProfit, previousTotalProfit)}
            />
            <StatCard
              label={t('reports.summary.businessProfit')}
              value={<Money amountMinor={businessTotals.profitMinor} animate={false} />}
              hint={t('reports.summary.businessHint')}
              icon={Store}
              tone="amber"
              delta={deltaFor(businessTotals.profitMinor, previousBusinessProfit)}
            />
            <StatCard
              label={t('reports.summary.debtProfit')}
              value={<Money amountMinor={debtMarkup} animate={false} />}
              hint={t('reports.summary.debtHint')}
              icon={HandCoins}
              tone="income"
              delta={deltaFor(debtMarkup, previousDebtMarkup)}
            />
            <StatCard
              label={t('reports.summary.netCashflow')}
              value={<Money amountMinor={totals.netMinor} animate={false} />}
              hint={t('reports.comparison.previous')}
              icon={TrendingDown}
              delta={deltaFor(totals.netMinor, previousTotals.netMinor)}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <StatCard
              label={t('reports.summary.income')}
              value={<Money amountMinor={totals.incomeMinor} animate={false} />}
              icon={TrendingUp}
              tone="income"
              delta={deltaFor(totals.incomeMinor, previousTotals.incomeMinor)}
            />
            <StatCard
              label={t('reports.summary.expense')}
              value={<Money amountMinor={totals.expenseMinor} animate={false} />}
              icon={TrendingDown}
              tone="expense"
              delta={deltaFor(totals.expenseMinor, previousTotals.expenseMinor, false)}
            />
            <StatCard
              label={t('reports.summary.margin')}
              value={margin == null ? '—' : `${money.formatNumber(margin, 1)}%`}
              hint={t('reports.cashflow.transactions', { count: entries.length })}
              icon={Percent}
            />
          </div>
        </div>
      ),
    },
    {
      value: 'cashflow',
      label: t('reports.tabs.cashflow'),
      icon: TrendingUp,
      content: (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label={t('reports.cashflow.income')}
              value={<Money amountMinor={totals.incomeMinor} animate={false} />}
              icon={TrendingUp}
              tone="income"
              delta={deltaFor(totals.incomeMinor, previousTotals.incomeMinor)}
            />
            <StatCard
              label={t('reports.cashflow.expense')}
              value={<Money amountMinor={totals.expenseMinor} animate={false} />}
              icon={TrendingDown}
              tone="expense"
              delta={deltaFor(totals.expenseMinor, previousTotals.expenseMinor, false)}
            />
            <StatCard
              label={t('reports.cashflow.net')}
              value={<Money amountMinor={totals.netMinor} animate={false} />}
              hint={t('reports.cashflow.transactions', { count: entries.length })}
              icon={WalletIcon}
              delta={deltaFor(totals.netMinor, previousTotals.netMinor)}
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{t('reports.cashflow.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              {entries.length === 0 ? (
                <EmptyNote>{t('reports.cashflow.empty')}</EmptyNote>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-content-muted">
                        <th className="py-2 pr-4 font-semibold">{t('reports.table.metric')}</th>
                        <th className="py-2 text-right font-semibold">
                          {t('reports.table.amount')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {cashflowMonths.map((month) => (
                        <tr key={month.key}>
                          <td className="py-2.5 pr-4 font-medium text-content">{month.label}</td>
                          <td className="py-2.5 text-right text-content-muted">
                            <span className="text-income-700 dark:text-income-400">
                              +{money.format(month.incomeMinor, money.displayCurrency)}
                            </span>
                            {' · '}
                            <span className="text-expense-700 dark:text-expense-400">
                              −{money.format(month.expenseMinor, money.displayCurrency)}
                            </span>
                            {' · '}
                            <span className="font-semibold text-content">
                              {money.format(month.netMinor, money.displayCurrency)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      value: 'categories',
      label: t('reports.tabs.categories'),
      icon: Percent,
      content: (
        <div className="space-y-6">
          <div className="inline-flex rounded-full border border-line bg-surface-muted p-1">
            {(['expense', 'income'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={categoryKind === kind}
                onClick={() => setCategoryKind(kind)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
                  categoryKind === kind
                    ? 'bg-white text-content shadow-sm dark:bg-slate-800'
                    : 'text-content-muted hover:text-content',
                )}
              >
                {t(
                  kind === 'expense'
                    ? 'reports.categories.expenseTab'
                    : 'reports.categories.incomeTab',
                )}
              </button>
            ))}
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{t('reports.categories.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              {categoryTotals.length === 0 ? (
                <EmptyNote>{t('reports.categories.empty')}</EmptyNote>
              ) : (
                <ul className="space-y-4">
                  {categoryTotals.map((item) => {
                    const category = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
                    const amount =
                      categoryKind === 'expense' ? totals.expenseMinor : totals.incomeMinor;
                    const percent = amount > 0 ? (item.totalMinor / amount) * 100 : 0;
                    return (
                      <li key={item.categoryId ?? 'uncategorized'}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: category?.color ?? 'rgb(var(--brand-500))',
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium text-content">
                              {category
                                ? getDefaultLabel(category.name, t)
                                : t('reports.categories.uncategorized')}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums text-content-muted">
                            <span className="font-semibold text-content">
                              {money.format(item.totalMinor, money.displayCurrency)}
                            </span>{' '}
                            · {money.formatNumber(percent, 1)}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              categoryKind === 'expense' ? 'bg-expense-500' : 'bg-income-500',
                            )}
                            style={{ width: `${Math.min(100, Math.max(percent, 1))}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      value: 'debts',
      label: t('reports.tabs.debts'),
      icon: HandCoins,
      content: (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t('reports.debts.outstanding')}
              value={<Money amountMinor={debtTotals.outstanding} animate={false} />}
              icon={HandCoins}
              tone="income"
            />
            <StatCard
              label={t('reports.debts.collected')}
              value={<Money amountMinor={debtTotals.paid} animate={false} />}
              icon={WalletIcon}
            />
            <StatCard
              label={t('reports.debts.expectedProfit')}
              value={<Money amountMinor={debtTotals.expected} animate={false} />}
              icon={TrendingUp}
              tone="amber"
            />
            <StatCard
              label={t('reports.debts.realizedProfit')}
              value={<Money amountMinor={debtTotals.realized} animate={false} />}
              icon={TrendingUp}
              tone="income"
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{t('reports.debts.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              {debtRows.length === 0 ? (
                <EmptyNote>{t('reports.debts.empty')}</EmptyNote>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[46rem] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-content-muted">
                        <th className="py-2 pr-4 font-semibold">{t('reports.debts.person')}</th>
                        <th className="py-2 pr-4 font-semibold">{t('reports.debts.direction')}</th>
                        <th className="py-2 pr-4 text-right font-semibold">
                          {t('reports.debts.outstanding')}
                        </th>
                        <th className="py-2 pr-4 text-right font-semibold">
                          {t('reports.debts.collected')}
                        </th>
                        <th className="py-2 pr-4 text-right font-semibold">
                          {t('reports.debts.expectedProfit')}
                        </th>
                        <th className="py-2 pr-4 font-semibold">{t('reports.debts.dueDate')}</th>
                        <th className="py-2 font-semibold">{t('reports.debts.status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {debtRows.map((row) => (
                        <tr key={row.debt.id}>
                          <td className="py-2.5 pr-4 font-medium text-content">
                            {row.debt.counterpartyName}
                          </td>
                          <td className="py-2.5 pr-4">
                            <Badge
                              variant={row.debt.direction === 'receivable' ? 'success' : 'danger'}
                              size="sm"
                            >
                              {row.debt.direction === 'receivable'
                                ? t('reports.debts.receivableShort')
                                : t('reports.debts.payableShort')}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-content">
                            {money.format(
                              toDisplay(row.balance.outstandingMinor, row.debt.currency),
                              money.displayCurrency,
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-content-muted">
                            {money.format(
                              toDisplay(row.balance.paidMinor, row.debt.currency),
                              money.displayCurrency,
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-content-muted">
                            {money.format(row.expectedMinor, money.displayCurrency)}
                          </td>
                          <td className="py-2.5 pr-4 text-content-muted">
                            {row.debt.dueDate ? money.formatDate(row.debt.dueDate) : '—'}
                          </td>
                          <td className="py-2.5">
                            <Badge
                              variant={
                                row.status === 'overdue'
                                  ? 'danger'
                                  : row.status === 'partial'
                                    ? 'warning'
                                    : 'neutral'
                              }
                              size="sm"
                            >
                              {t(`debts.statuses.${row.status}`)}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      value: 'business',
      label: t('reports.tabs.business'),
      icon: Store,
      content: (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t('reports.business.revenue')}
              value={<Money amountMinor={businessTotals.revenueMinor} animate={false} />}
              icon={Store}
              tone="brand"
            />
            <StatCard
              label={t('reports.business.profit')}
              value={<Money amountMinor={businessTotals.profitMinor} animate={false} />}
              icon={TrendingUp}
              tone="amber"
              delta={deltaFor(businessTotals.profitMinor, previousBusinessProfit)}
            />
            <StatCard
              label={t('reports.business.realized')}
              value={<Money amountMinor={businessTotals.realizedMinor} animate={false} />}
              icon={TrendingUp}
              tone="income"
            />
            <StatCard
              label={t('reports.business.salesCount')}
              value={money.formatNumber(salesRows.length, 0)}
              icon={BarChart3}
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{t('reports.business.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              {salesRows.length === 0 ? (
                <EmptyNote>{t('reports.business.empty')}</EmptyNote>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[44rem] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-content-muted">
                        <th className="py-2 pr-4 font-semibold">{t('reports.business.date')}</th>
                        <th className="py-2 pr-4 font-semibold">{t('reports.business.buyer')}</th>
                        <th className="py-2 pr-4 font-semibold">{t('reports.business.item')}</th>
                        <th className="py-2 pr-4 text-right font-semibold">
                          {t('reports.business.salePrice')}
                        </th>
                        <th className="py-2 pr-4 text-right font-semibold">
                          {t('reports.business.profit')}
                        </th>
                        <th className="py-2 pr-4 text-right font-semibold">
                          {t('reports.business.realized')}
                        </th>
                        <th className="py-2 font-semibold">{t('reports.debts.status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {salesRows.map((row) => (
                        <tr key={row.sale.id}>
                          <td className="py-2.5 pr-4 text-content-muted">
                            {money.formatDate(row.sale.soldAt)}
                          </td>
                          <td className="py-2.5 pr-4 font-medium text-content">
                            {row.sale.buyerName}
                          </td>
                          <td className="py-2.5 pr-4 text-content-muted">{row.itemName}</td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-content">
                            <Money
                              amountMinor={row.sale.salePriceMinor}
                              currency={row.sale.currency}
                              animate={false}
                            />
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-content">
                            <Money
                              amountMinor={row.profitMinor}
                              currency={row.sale.currency}
                              animate={false}
                            />
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-content-muted">
                            <Money
                              amountMinor={row.realizedMinor}
                              currency={row.sale.currency}
                              animate={false}
                            />
                          </td>
                          <td className="py-2.5">
                            <Badge
                              variant={
                                row.paymentStatus === 'paid'
                                  ? 'success'
                                  : row.paymentStatus === 'partial'
                                    ? 'warning'
                                    : 'neutral'
                              }
                              size="sm"
                            >
                              {t(`business.paymentStatus.${row.paymentStatus}`)}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
            {t('reports.eyebrow')}
          </p>
          <h1 className="mt-2 text-title text-content">{t('reports.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-content-muted">{t('reports.description')}</p>
        </div>
        <div className="print-hide flex flex-wrap items-center gap-2">
          <span className="mr-1 hidden text-xs font-semibold uppercase tracking-wide text-content-subtle sm:inline">
            {t('reports.export.label')}
          </span>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FileText className="h-4 w-4" aria-hidden="true" />}
            loading={exporting === 'csv'}
            disabled={exporting != null && exporting !== 'csv'}
            onClick={() => void runExport('csv')}
          >
            {t('reports.export.csv')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
            loading={exporting === 'xlsx'}
            disabled={exporting != null && exporting !== 'xlsx'}
            onClick={() => void runExport('xlsx')}
          >
            {t('reports.export.xlsx')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FileDown className="h-4 w-4" aria-hidden="true" />}
            loading={exporting === 'pdf'}
            disabled={exporting != null && exporting !== 'pdf'}
            onClick={() => void runExport('pdf')}
          >
            {t('reports.export.pdf')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            {t('reports.export.print')}
          </Button>
        </div>
      </header>

      <section className="print-hide mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-content-muted">
              {t('reports.filters.period')}
            </p>
            <div
              role="group"
              aria-label={t('reports.filters.period')}
              className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-surface-muted p-1"
            >
              {periodOrder.map((key) => (
                <PeriodPill
                  key={key}
                  value={key}
                  current={period}
                  label={t(`reports.periods.${key}`)}
                  onSelect={setPeriod}
                />
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {period === 'custom' && (
              <>
                <DatePicker
                  id="reports-start"
                  label={t('reports.filters.start')}
                  value={customStart}
                  max={customEnd}
                  onChange={(event) => setCustomStart(event.target.value)}
                />
                <DatePicker
                  id="reports-end"
                  label={t('reports.filters.end')}
                  value={customEnd}
                  min={customStart}
                  onChange={(event) => setCustomEnd(event.target.value)}
                />
              </>
            )}
            <Select
              id="reports-wallet"
              label={t('reports.filters.wallet')}
              value={walletId}
              onChange={(event) => setWalletId(event.target.value)}
              options={walletOptions}
            />
            <Select
              id="reports-category"
              label={t('reports.filters.category')}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              options={categoryOptions}
            />
          </div>
          <p className="text-xs text-content-muted">
            {periodLabel} · {walletLabel} · {categoryLabel}
          </p>
        </div>
      </section>

      <section className="print-hide mt-6">
        <Tabs
          items={tabItems}
          value={activeTab}
          onChange={setActiveTab}
          aria-label={t('reports.title')}
        />
      </section>

      <section className="print-report print-only mt-8">
        <header className="mb-6 border-b border-slate-300 pb-4">
          <h1 className="text-2xl font-bold text-slate-900">{reportModel.title}</h1>
          {reportModel.subtitle && (
            <p className="mt-1 text-sm text-slate-600">{reportModel.subtitle}</p>
          )}
          <p className="mt-1 text-xs text-slate-500">{reportModel.generatedLabel}</p>
        </header>
        <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {reportModel.summary.map((item) => (
            <div key={item.label} className="print-surface rounded-lg border border-slate-300 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">{item.label}</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{item.value}</p>
            </div>
          ))}
        </div>
        <div className="space-y-6">
          {reportModel.sections.map((section) => (
            <div key={section.title}>
              <h2 className="mb-2 text-sm font-bold text-slate-900">{section.title}</h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100">
                    {section.columns.map((column, index) => (
                      <th
                        key={`${section.title}-${column}-${index}`}
                        className="px-2 py-1.5 text-left font-semibold text-slate-700"
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.rows.length === 0 ? (
                    <tr>
                      <td colSpan={section.columns.length} className="px-2 py-3 text-slate-500">
                        —
                      </td>
                    </tr>
                  ) : (
                    section.rows.map((row, rowIndex) => (
                      <tr
                        key={`${section.title}-row-${rowIndex}`}
                        className="border-b border-slate-200"
                      >
                        {row.map((cell, cellIndex) => (
                          <td
                            key={`${section.title}-cell-${rowIndex}-${cellIndex}`}
                            className="px-2 py-1.5 text-slate-800"
                          >
                            {cell == null ? '' : String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
