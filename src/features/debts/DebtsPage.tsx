import { useCallback, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  HandCoins,
  MessageCircle,
  Plus,
  TrendingUp,
  TriangleAlert,
  WalletCards,
} from 'lucide-react';
import { toast } from 'sonner';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { Tabs } from '@/components/ui/Tabs';
import { db } from '@/db';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import { calculateWalletBalances } from '@/lib/balances';
import {
  getDebtBalance,
  getDebtDisplayStatus,
  getDebtExpectedProfitMinor,
  getDebtRealizedProfitMinor,
} from '@/lib/debt-calculations';
import { deleteDebt } from '@/lib/debt-service';
import { downloadDebtStatement } from '@/lib/debt-statement';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import type {
  CurrencyCode,
  Debt,
  DebtContact,
  DebtDirection,
  DebtDisplayStatus,
  DebtPayment,
  Transaction,
  Wallet,
} from '@/types';
import { PlanningCollection } from '@/features/planning-shared/PlanningCollection';
import { PlanningLoading, PlanningShell } from '@/features/planning-shared/PlanningShell';
import { todayDate } from '@/features/planning-shared/planning-utils';
import { DebtCard } from './DebtCard';
import { DebtDetail } from './DebtDetail';
import { DebtForm } from './DebtForm';
import { DebtLedgerMigrationDialog } from './DebtLedgerMigrationDialog';
import { PaymentForm } from './PaymentForm';
import { ReminderDialog } from './ReminderDialog';

interface DebtsData {
  debts: Debt[];
  payments: DebtPayment[];
  contacts: DebtContact[];
  wallets: Wallet[];
  transactions: Transaction[];
}

type DebtTab = 'receivable' | 'payable' | 'history';
type StatusFilter = 'all' | DebtDisplayStatus;
type DebtSort = 'dueSoonest' | 'newest' | 'amountDesc';
type Tone = 'income' | 'expense' | 'brand' | 'warning' | 'danger';

interface ConvertedTotal {
  total: number;
  missing: boolean;
  hasData: boolean;
}

interface PersonGroup {
  key: string;
  name: string;
  phone?: string;
  debts: Debt[];
  outstanding: ConvertedTotal;
}

interface EditorState {
  open: boolean;
  direction: DebtDirection;
  id?: string;
  initialName?: string;
}

interface PaymentState {
  debtId: string;
  paymentId?: string;
}

interface ReminderTarget {
  key: string;
  name: string;
  phone?: string;
}

const toneStyles: Record<Tone, { box: string; icon: string }> = {
  income: {
    box: 'bg-income-50 dark:bg-income-500/10',
    icon: 'text-income-700 dark:text-income-300',
  },
  expense: {
    box: 'bg-expense-50 dark:bg-expense-500/10',
    icon: 'text-expense-700 dark:text-expense-300',
  },
  brand: {
    box: 'bg-brand-50 dark:bg-brand-500/10',
    icon: 'text-brand-600 dark:text-brand-300',
  },
  warning: {
    box: 'bg-warning-50 dark:bg-warning-500/10',
    icon: 'text-warning-700 dark:text-warning-300',
  },
  danger: {
    box: 'bg-expense-50 dark:bg-expense-500/10',
    icon: 'text-expense-700 dark:text-expense-300',
  },
};

function SummaryTile({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  alert = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  tone: Tone;
  alert?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-xl',
            toneStyles[tone].box,
          )}
        >
          <Icon className={cn('h-4 w-4', toneStyles[tone].icon)} aria-hidden="true" />
        </span>
        {alert && (
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-expense-400 opacity-75 motion-reduce:hidden" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-expense-500" />
          </span>
        )}
      </div>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
        {label}
      </p>
      <p className="mt-0.5 truncate text-lg font-bold tabular-nums text-content" title={value}>
        {value}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-content-muted" title={hint}>
        {hint}
      </p>
    </div>
  );
}

function debtContactKey(debt: Debt): string {
  return debt.contactId ?? `name:${debt.counterpartyName.trim().toLocaleLowerCase()}`;
}

function groupDebts(debts: Debt[], paymentsByDebt: Map<string, DebtPayment[]>): PersonGroup[] {
  const groups = new Map<string, PersonGroup>();
  for (const debt of debts) {
    const key = debtContactKey(debt);
    const balance = getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []);
    const current = groups.get(key);
    const existing = current?.outstanding ?? { total: 0, missing: false, hasData: false };
    groups.set(key, {
      key,
      name: current?.name ?? debt.counterpartyName,
      ...(current?.phone || debt.phone ? { phone: current?.phone ?? debt.phone } : {}),
      debts: [...(current?.debts ?? []), debt],
      outstanding: {
        total: existing.total,
        missing: existing.missing,
        hasData: existing.hasData || balance.outstandingMinor > 0,
      },
    });
  }
  return [...groups.values()].sort((left, right) => left.name.localeCompare(right.name));
}

export default function DebtsPage() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  useDocumentTitle(t('debts.title'));
  const today = todayDate();
  const [tab, setTab] = useState<DebtTab>('receivable');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<DebtSort>('dueSoonest');
  const [editor, setEditor] = useState<EditorState>({ open: false, direction: 'receivable' });
  const [payment, setPayment] = useState<PaymentState>();
  const [detailId, setDetailId] = useState<string>();
  const [reminder, setReminder] = useState<ReminderTarget>();
  const [deleteTarget, setDeleteTarget] = useState<Debt>();
  const [deleting, setDeleting] = useState(false);
  const [statementKey, setStatementKey] = useState<string>();

  const data = useLiveQuery<DebtsData | undefined>(async () => {
    if (!user) return undefined;
    const [debts, payments, contacts, wallets, transactions] = await Promise.all([
      db.debts
        .where('userId')
        .equals(user.id)
        .filter((debt) => !debt.deletedAt)
        .toArray(),
      db.debtPayments
        .where('userId')
        .equals(user.id)
        .filter((item) => !item.deletedAt)
        .toArray(),
      db.debtContacts
        .where('userId')
        .equals(user.id)
        .filter((contact) => !contact.deletedAt)
        .toArray(),
      db.wallets
        .where('userId')
        .equals(user.id)
        .filter((wallet) => !wallet.deletedAt)
        .toArray(),
      db.transactions.where('userId').equals(user.id).toArray(),
    ]);
    payments.sort((left, right) => right.paidAt.localeCompare(left.paidAt));
    contacts.sort((left, right) => left.name.localeCompare(right.name));
    wallets.sort((left, right) => left.name.localeCompare(right.name));
    return { debts, payments, contacts, wallets, transactions };
  }, [user?.id]);

  const walletBalances = useMemo(
    () => calculateWalletBalances(data?.wallets ?? [], data?.transactions ?? []),
    [data?.wallets, data?.transactions],
  );

  const paymentsByDebt = useMemo(() => {
    const grouped = new Map<string, DebtPayment[]>();
    for (const item of data?.payments ?? []) {
      const list = grouped.get(item.debtId) ?? [];
      list.push(item);
      grouped.set(item.debtId, list);
    }
    return grouped;
  }, [data?.payments]);

  const convert = money.convert;
  const sumConverted = useCallback(
    (items: Array<{ amountMinor: number; currency: CurrencyCode }>): ConvertedTotal => {
      let total = 0;
      let missing = false;
      for (const item of items) {
        const converted = convert(item.amountMinor, item.currency);
        if (converted == null) missing = true;
        else total += converted;
      }
      return { total, missing, hasData: items.length > 0 };
    },
    [convert],
  );

  const summary = useMemo(() => {
    const debts = data?.debts ?? [];
    const receivables = debts.filter((debt) => debt.direction === 'receivable');
    const payables = debts.filter((debt) => debt.direction === 'payable');
    const balanceOf = (debt: Debt) => getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []);
    return {
      receivable: sumConverted(
        receivables
          .filter((debt) => balanceOf(debt).outstandingMinor > 0)
          .map((debt) => ({
            amountMinor: balanceOf(debt).outstandingMinor,
            currency: debt.currency,
          })),
      ),
      payable: sumConverted(
        payables
          .filter((debt) => balanceOf(debt).outstandingMinor > 0)
          .map((debt) => ({
            amountMinor: balanceOf(debt).outstandingMinor,
            currency: debt.currency,
          })),
      ),
      expectedProfit: sumConverted(
        receivables.map((debt) => ({
          amountMinor: getDebtExpectedProfitMinor(debt),
          currency: debt.currency,
        })),
      ),
      realizedProfit: sumConverted(
        receivables.map((debt) => ({
          amountMinor: getDebtRealizedProfitMinor(debt, paymentsByDebt.get(debt.id) ?? []),
          currency: debt.currency,
        })),
      ),
      overdueCount: debts.filter(
        (debt) =>
          getDebtDisplayStatus(debt, paymentsByDebt.get(debt.id) ?? [], today) === 'overdue',
      ).length,
    };
  }, [data?.debts, paymentsByDebt, today, sumConverted]);

  const counts = useMemo(() => {
    const debts = data?.debts ?? [];
    const balanceOf = (debt: Debt) => getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []);
    return {
      receivable: debts.filter(
        (debt) => debt.direction === 'receivable' && balanceOf(debt).outstandingMinor > 0,
      ).length,
      payable: debts.filter(
        (debt) => debt.direction === 'payable' && balanceOf(debt).outstandingMinor > 0,
      ).length,
      history: debts.filter((debt) => balanceOf(debt).outstandingMinor <= 0).length,
    };
  }, [data?.debts, paymentsByDebt]);

  const formatTotal = (value: ConvertedTotal) => {
    if (!value.hasData) return money.format(0, money.displayCurrency);
    return value.missing ? '—' : money.format(value.total, money.displayCurrency);
  };

  const tabDebts = useMemo(() => {
    const debts = data?.debts ?? [];
    const balanceOf = (debt: Debt) => getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []);
    return debts.filter((debt) => {
      const outstanding = balanceOf(debt).outstandingMinor;
      if (tab === 'history') return outstanding <= 0;
      return debt.direction === tab && outstanding > 0;
    });
  }, [data?.debts, paymentsByDebt, tab]);

  const filteredDebts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const filtered = tabDebts.filter((debt) => {
      if (statusFilter !== 'all') {
        const status = getDebtDisplayStatus(debt, paymentsByDebt.get(debt.id) ?? [], today);
        if (status !== statusFilter) return false;
      }
      if (!query) return true;
      return [debt.counterpartyName, debt.productType, debt.description, debt.notes, debt.phone]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLocaleLowerCase().includes(query));
    });
    const balanceOf = (debt: Debt) => getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []);
    return [...filtered].sort((left, right) => {
      if (sort === 'newest') return right.openedAt.localeCompare(left.openedAt);
      if (sort === 'amountDesc') {
        const leftAmount = convert(balanceOf(left).outstandingMinor, left.currency) ?? 0;
        const rightAmount = convert(balanceOf(right).outstandingMinor, right.currency) ?? 0;
        return rightAmount - leftAmount;
      }
      return (
        (left.dueDate || '9999-12-31').localeCompare(right.dueDate || '9999-12-31') ||
        right.openedAt.localeCompare(left.openedAt)
      );
    });
  }, [tabDebts, search, statusFilter, sort, paymentsByDebt, today, convert]);

  const groups = useMemo(() => {
    const built = groupDebts(filteredDebts, paymentsByDebt);
    return built.map((group) => ({
      ...group,
      outstanding: sumConverted(
        group.debts.map((debt) => ({
          amountMinor: getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []).outstandingMinor,
          currency: debt.currency,
        })),
      ),
    }));
  }, [filteredDebts, paymentsByDebt, sumConverted]);

  const editing = editor.id ? data?.debts.find((debt) => debt.id === editor.id) : undefined;
  const paymentDebt = payment ? data?.debts.find((debt) => debt.id === payment.debtId) : undefined;
  const paymentExisting = payment?.paymentId
    ? data?.payments.find((item) => item.id === payment.paymentId)
    : undefined;
  const detailDebt = detailId ? data?.debts.find((debt) => debt.id === detailId) : undefined;
  const reminderDebts = useMemo(() => {
    if (!reminder || !data) return [];
    return data.debts.filter(
      (debt) =>
        debtContactKey(debt) === reminder.key &&
        getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []).outstandingMinor > 0,
    );
  }, [reminder, data, paymentsByDebt]);
  const reminderPhone = reminder?.phone || reminderDebts.find((debt) => debt.phone)?.phone;

  const openCreate = (direction: DebtDirection, initialName?: string) => {
    setEditor({
      open: true,
      direction,
      ...(initialName ? { initialName } : {}),
    });
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSort('dueSoonest');
  };

  const changeStatusFilter = (value: string) => {
    const allowed: StatusFilter[] = ['all', 'unpaid', 'partial', 'paid', 'overdue'];
    if (allowed.includes(value as StatusFilter)) setStatusFilter(value as StatusFilter);
  };

  const changeSort = (value: string) => {
    if (value === 'dueSoonest' || value === 'newest' || value === 'amountDesc') setSort(value);
  };

  const confirmDelete = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDebt(user.id, deleteTarget.id);
      toast.success(t('debts.deleted'));
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setDeleting(false);
    }
  };

  const handleStatement = async (target: ReminderTarget) => {
    if (!data) return;
    const statementDebts = data.debts
      .filter((debt) => debtContactKey(debt) === target.key)
      .sort((left, right) => left.openedAt.localeCompare(right.openedAt));
    if (statementDebts.length === 0) return;
    const toastId = `debt-statement-${target.key}`;
    setStatementKey(target.key);
    toast.loading(t('debts.statement.downloading'), { id: toastId });
    const debtsWithPayments = statementDebts.map((debt) => ({
      debt,
      payments: paymentsByDebt.get(debt.id) ?? [],
    }));
    const paymentsById: Record<string, DebtPayment[]> = {};
    for (const entry of debtsWithPayments) paymentsById[entry.debt.id] = entry.payments;
    const totals = {
      paid: sumConverted(
        debtsWithPayments.map(({ debt, payments }) => ({
          amountMinor: getDebtBalance(debt, payments).paidMinor,
          currency: debt.currency,
        })),
      ),
      outstanding: sumConverted(
        debtsWithPayments.map(({ debt, payments }) => ({
          amountMinor: getDebtBalance(debt, payments).outstandingMinor,
          currency: debt.currency,
        })),
      ),
      expectedProfit: sumConverted(
        statementDebts
          .filter((debt) => debt.direction === 'receivable')
          .map((debt) => ({
            amountMinor: getDebtExpectedProfitMinor(debt),
            currency: debt.currency,
          })),
      ),
      realizedProfit: sumConverted(
        statementDebts
          .filter((debt) => debt.direction === 'receivable')
          .map((debt) => ({
            amountMinor: getDebtRealizedProfitMinor(debt, paymentsByDebt.get(debt.id) ?? []),
            currency: debt.currency,
          })),
      ),
    };
    try {
      await downloadDebtStatement({
        personName: target.name,
        ...(target.phone ? { phone: target.phone } : {}),
        debts: statementDebts,
        paymentsByDebtId: paymentsById,
        summaryMinor: {
          paid: totals.paid.total,
          outstanding: totals.outstanding.total,
          expectedProfit: totals.expectedProfit.total,
          realizedProfit: totals.realizedProfit.total,
        },
        today,
        labels: {
          appName: t('common.appName'),
          title: t('debts.statement.title'),
          person: t('debts.statement.person'),
          phone: t('debts.statement.phone'),
          generated: t('debts.statement.generated', { date: '{{date}}' }),
          summary: t('debts.statement.summary'),
          totalRecords: t('debts.statement.totalRecords'),
          totalPaid: t('debts.statement.totalPaid'),
          outstanding: t('debts.statement.outstanding'),
          expectedProfit: t('debts.statement.expectedProfit'),
          realizedProfit: t('debts.statement.realizedProfit'),
          records: t('debts.statement.records'),
          payments: t('debts.statement.payments'),
          noRecords: t('debts.statement.noRecords'),
          noPayments: t('debts.statement.noPayments'),
          columns: {
            date: t('debts.statement.columns.date'),
            product: t('debts.statement.columns.product'),
            amount: t('debts.statement.columns.amount'),
            paid: t('debts.statement.columns.paid'),
            remaining: t('debts.statement.columns.remaining'),
            status: t('debts.statement.columns.status'),
          },
        },
        formatAmount: (amountMinor, currency) => money.format(amountMinor, currency),
        formatTotal: (amountMinor) => money.format(amountMinor, money.displayCurrency),
        formatDate: (value) =>
          money.formatDate(value.includes('T') ? value : `${value}T00:00:00`, {
            dateStyle: 'medium',
          }),
        statusLabel: (status) => t(`debts.statuses.${status}`),
      });
      toast.success(t('debts.statement.downloaded'), { id: toastId });
    } catch {
      toast.error(t('debts.statement.failed'), { id: toastId });
    } finally {
      setStatementKey(undefined);
    }
  };

  if (!user) return null;

  const renderDebts = (nextTab: DebtTab) => {
    if (data === undefined) return null;
    if (groups.length === 0) {
      const filtersActive = search.trim() !== '' || statusFilter !== 'all';
      if (filtersActive) {
        return (
          <EmptyState
            icon={HandCoins}
            title={t('debts.filters.emptyTitle')}
            description={t('debts.filters.emptyDescription')}
            action={
              <Button variant="secondary" onClick={resetFilters}>
                {t('debts.filters.reset')}
              </Button>
            }
          />
        );
      }
      if (nextTab === 'history') {
        return (
          <EmptyState
            icon={HandCoins}
            title={t('debts.history.emptyTitle')}
            description={t('debts.history.emptyDescription')}
          />
        );
      }
      const payable = nextTab === 'payable';
      return (
        <EmptyState
          icon={payable ? ArrowUpRight : ArrowDownLeft}
          title={t(payable ? 'debts.empty.payableTitle' : 'debts.empty.receivableTitle')}
          description={t(
            payable ? 'debts.empty.payableDescription' : 'debts.empty.receivableDescription',
          )}
          action={
            <Button onClick={() => openCreate(payable ? 'payable' : 'receivable')}>
              {t(payable ? 'debts.empty.addPayable' : 'debts.empty.addReceivable')}
            </Button>
          }
        />
      );
    }
    return (
      <PlanningCollection
        label={t(nextTab === 'history' ? 'debts.history.title' : `debts.tabs.${nextTab}`)}
        className="space-y-5"
      >
        {groups.map((group) => (
          <section
            key={group.key}
            className="rounded-3xl border border-line bg-surface-muted/30 p-4 sm:p-5"
            aria-label={group.name}
          >
            <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-gradient text-sm font-bold text-white shadow-glow">
                  {group.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-bold text-content">{group.name}</p>
                  <p className="truncate text-xs text-content-muted">
                    {group.phone || t('debts.person.noPhone')}
                    <span aria-hidden="true"> · </span>
                    {t('debts.person.debtCount', { count: group.debts.length })}
                    <span aria-hidden="true"> · </span>
                    <span className="font-semibold text-content">
                      {t('debts.person.outstanding')}: {formatTotal(group.outstanding)}
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {nextTab !== 'history' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<MessageCircle className="h-4 w-4" aria-hidden="true" />}
                    onClick={() =>
                      setReminder({
                        key: group.key,
                        name: group.name,
                        ...(group.phone ? { phone: group.phone } : {}),
                      })
                    }
                  >
                    {t('debts.person.remind')}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  loading={statementKey === group.key}
                  leftIcon={<FileText className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    void handleStatement({
                      key: group.key,
                      name: group.name,
                      ...(group.phone ? { phone: group.phone } : {}),
                    })
                  }
                >
                  {t('debts.person.statement')}
                </Button>
                <Button
                  size="sm"
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    openCreate(
                      nextTab === 'payable'
                        ? 'payable'
                        : (group.debts[0]?.direction ?? 'receivable'),
                      group.name,
                    )
                  }
                >
                  {t('debts.person.addFor', { name: group.name })}
                </Button>
              </div>
            </header>
            <div className="grid gap-3 md:grid-cols-2">
              {group.debts.map((debt, index) => (
                <DebtCard
                  key={debt.id}
                  debt={debt}
                  payments={paymentsByDebt.get(debt.id) ?? []}
                  today={today}
                  index={index}
                  onPay={() => setPayment({ debtId: debt.id })}
                  onDetails={() => setDetailId(debt.id)}
                  onEdit={() => setEditor({ open: true, direction: debt.direction, id: debt.id })}
                  onDelete={() => setDeleteTarget(debt)}
                />
              ))}
            </div>
          </section>
        ))}
      </PlanningCollection>
    );
  };

  return (
    <>
      <PlanningShell
        title={t('debts.title')}
        description={t('debts.description')}
        eyebrow={t('debts.eyebrow')}
        actions={
          <Button
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => openCreate(tab === 'payable' ? 'payable' : 'receivable')}
          >
            {t('debts.add')}
          </Button>
        }
      >
        {data === undefined ? (
          <PlanningLoading label={t('common.loading')} />
        ) : (
          <div className="space-y-5">
            <section
              aria-label={t('debts.summary.receivable')}
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
            >
              <SummaryTile
                icon={ArrowDownLeft}
                label={t('debts.summary.receivable')}
                value={formatTotal(summary.receivable)}
                hint={t('debts.summary.receivableHint')}
                tone="income"
              />
              <SummaryTile
                icon={ArrowUpRight}
                label={t('debts.summary.payable')}
                value={formatTotal(summary.payable)}
                hint={t('debts.summary.payableHint')}
                tone="expense"
              />
              <SummaryTile
                icon={TrendingUp}
                label={t('debts.summary.expectedProfit')}
                value={formatTotal(summary.expectedProfit)}
                hint={t('debts.summary.expectedProfitHint')}
                tone="brand"
              />
              <SummaryTile
                icon={WalletCards}
                label={t('debts.summary.realizedProfit')}
                value={formatTotal(summary.realizedProfit)}
                hint={t('debts.summary.realizedProfitHint')}
                tone="warning"
              />
              <SummaryTile
                icon={TriangleAlert}
                label={t('debts.summary.overdue')}
                value={String(summary.overdueCount)}
                hint={t(
                  summary.overdueCount > 0
                    ? 'debts.summary.overdueHint'
                    : 'debts.summary.overdueHintEmpty',
                  { count: summary.overdueCount },
                )}
                tone="danger"
                alert={summary.overdueCount > 0}
              />
            </section>

            <div className="rounded-2xl border border-line bg-surface p-3 shadow-card">
              <div className="grid gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
                <SearchInput
                  label={t('common.search')}
                  placeholder={t('debts.filters.searchPlaceholder')}
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                />
                <Select
                  id="debts-status-filter"
                  label={t('debts.filters.status')}
                  value={statusFilter}
                  onChange={(event) => changeStatusFilter(event.currentTarget.value)}
                  options={[
                    { value: 'all', label: t('debts.filters.allStatuses') },
                    { value: 'unpaid', label: t('debts.statuses.unpaid') },
                    { value: 'partial', label: t('debts.statuses.partial') },
                    { value: 'paid', label: t('debts.statuses.paid') },
                    { value: 'overdue', label: t('debts.statuses.overdue') },
                  ]}
                />
                <Select
                  id="debts-sort"
                  label={t('debts.filters.sort')}
                  value={sort}
                  onChange={(event) => changeSort(event.currentTarget.value)}
                  options={[
                    { value: 'dueSoonest', label: t('debts.sorts.dueSoonest') },
                    { value: 'newest', label: t('debts.sorts.newest') },
                    { value: 'amountDesc', label: t('debts.sorts.amountDesc') },
                  ]}
                />
                <Button
                  variant="secondary"
                  onClick={resetFilters}
                  disabled={!search.trim() && statusFilter === 'all' && sort === 'dueSoonest'}
                >
                  {t('debts.filters.reset')}
                </Button>
              </div>
            </div>

            <Tabs<DebtTab>
              value={tab}
              onChange={setTab}
              aria-label={t('debts.title')}
              items={[
                {
                  value: 'receivable',
                  label: `${t('debts.tabs.receivable')} (${counts.receivable})`,
                  content: renderDebts('receivable'),
                },
                {
                  value: 'payable',
                  label: `${t('debts.tabs.payable')} (${counts.payable})`,
                  content: renderDebts('payable'),
                },
                {
                  value: 'history',
                  label: `${t('debts.tabs.history')} (${counts.history})`,
                  content: renderDebts('history'),
                },
              ]}
            />
          </div>
        )}
      </PlanningShell>

      {data !== undefined && editor.open && (
        <DebtForm
          key={`${editor.id ?? 'new'}:${editing?.direction ?? editor.direction}:${editor.initialName ?? ''}`}
          open
          direction={editing?.direction ?? editor.direction}
          contacts={data.contacts}
          wallets={data.wallets}
          walletBalances={walletBalances}
          {...(editing ? { existing: editing } : {})}
          paymentCount={editing ? (paymentsByDebt.get(editing.id)?.length ?? 0) : 0}
          {...(editor.initialName ? { initialName: editor.initialName } : {})}
          onClose={() => setEditor({ open: false, direction: editor.direction })}
        />
      )}

      {data !== undefined && payment && paymentDebt && (
        <PaymentForm
          key={`${paymentDebt.id}:${paymentExisting?.id ?? 'new'}`}
          open
          debt={paymentDebt}
          payments={paymentsByDebt.get(paymentDebt.id) ?? []}
          wallets={data.wallets}
          walletBalances={walletBalances}
          {...(paymentExisting ? { existing: paymentExisting } : {})}
          onClose={() => setPayment(undefined)}
        />
      )}

      {data !== undefined && detailDebt && (
        <DebtDetail
          key={detailDebt.id}
          open
          debt={detailDebt}
          payments={paymentsByDebt.get(detailDebt.id) ?? []}
          wallets={data.wallets}
          today={today}
          onClose={() => setDetailId(undefined)}
          onEdit={() => {
            setDetailId(undefined);
            setEditor({ open: true, direction: detailDebt.direction, id: detailDebt.id });
          }}
          onPayment={() => {
            setDetailId(undefined);
            setPayment({ debtId: detailDebt.id });
          }}
          onEditPayment={(item) => {
            setDetailId(undefined);
            setPayment({ debtId: detailDebt.id, paymentId: item.id });
          }}
        />
      )}

      {reminder && (
        <ReminderDialog
          key={reminder.key}
          open
          contactName={reminder.name}
          {...(reminderPhone ? { phone: reminderPhone } : {})}
          debts={reminderDebts}
          paymentsByDebt={paymentsByDebt}
          today={today}
          onClose={() => setReminder(undefined)}
        />
      )}

      {data !== undefined && (
        <DebtLedgerMigrationDialog wallets={data.wallets} walletBalances={walletBalances} />
      )}

      <ConfirmDialog
        open={deleteTarget !== undefined}
        onClose={() => setDeleteTarget(undefined)}
        onConfirm={() => void confirmDelete()}
        title={t('debts.delete.title')}
        description={t('debts.delete.description')}
        confirmLabel={t('common.delete')}
        loading={deleting}
      />
    </>
  );
}
