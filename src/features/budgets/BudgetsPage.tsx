import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { endOfMonth, format, startOfMonth } from 'date-fns';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Archive,
  ChartPie,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  TriangleAlert,
  Wallet as WalletIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Money } from '@/components/ui/Money';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { Tabs } from '@/components/ui/Tabs';
import { db } from '@/db';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import {
  calculateBudgetSpentMinor,
  getBudgetDateRange,
  setBudgetArchived,
} from '@/lib/budget-service';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { useAuthStore } from '@/store/authStore';
import type { Budget, Category, Transaction, Wallet } from '@/types';
import { cn } from '@/lib/utils';
import { PlanningCollection, PlanningItem } from '@/features/planning-shared/PlanningCollection';
import { PlanningLoading, PlanningShell } from '@/features/planning-shared/PlanningShell';
import { categoryLabel, walletLabel } from '@/features/planning-shared/planning-utils';
import { BudgetForm, BudgetFormLoading } from './BudgetForm';

interface BudgetData {
  budgets: Budget[];
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
}

type BudgetFilter = 'active' | 'archived';

export default function BudgetsPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const reduceMotion = useReducedMotion();
  const [filter, setFilter] = useState<BudgetFilter>('active');
  const [editor, setEditor] = useState<{ open: boolean; id?: string }>({ open: false });
  const [archiveTarget, setArchiveTarget] = useState<Budget>();
  const [updatingId, setUpdatingId] = useState<string>();
  const monthStart = format(startOfMonth(new Date()), 'yyyy-MM-dd');
  const monthEnd = format(endOfMonth(new Date()), 'yyyy-MM-dd');
  useDocumentTitle(t('budgets.title'));

  const data = useLiveQuery<BudgetData | undefined>(async () => {
    if (!user) return undefined;
    const [budgets, wallets, categories, transactions] = await Promise.all([
      db.budgets
        .where('userId')
        .equals(user.id)
        .filter((budget) => !budget.deletedAt)
        .toArray(),
      db.wallets
        .where('userId')
        .equals(user.id)
        .filter((wallet) => !wallet.deletedAt)
        .toArray(),
      db.categories
        .where('userId')
        .equals(user.id)
        .filter((category) => !category.deletedAt)
        .toArray(),
      db.transactions
        .where('[userId+occurredAt]')
        .between(
          [user.id, `${monthStart}T00:00:00.000Z`],
          [user.id, `${monthEnd}T23:59:59.999Z`],
          true,
          true,
        )
        .filter(
          (transaction) =>
            transaction.type === 'expense' &&
            transaction.status === 'cleared' &&
            !transaction.deletedAt,
        )
        .toArray(),
    ]);
    budgets.sort((left, right) => {
      if (left.isArchived !== right.isArchived) return left.isArchived ? 1 : -1;
      return left.name.localeCompare(right.name);
    });
    return { budgets, wallets, categories, transactions };
  }, [user?.id, monthStart, monthEnd]);

  const activeBudgets = useMemo(
    () =>
      (data?.budgets ?? []).filter(
        (budget) =>
          !budget.isArchived &&
          budget.periodType === 'monthly' &&
          getBudgetDateRange(budget).start === monthStart,
      ),
    [data?.budgets, monthStart],
  );
  const archivedBudgets = useMemo(
    () => (data?.budgets ?? []).filter((budget) => budget.isArchived),
    [data?.budgets],
  );
  const filtered = filter === 'active' ? activeBudgets : archivedBudgets;

  const summary = useMemo(() => {
    const transactions = data?.transactions ?? [];
    const wallets = data?.wallets ?? [];
    let spent = 0;
    let budgeted = 0;
    let attention = 0;
    let over = 0;
    for (const budget of activeBudgets) {
      const spentMinor = calculateBudgetSpentMinor(budget, transactions, wallets, {
        baseCurrency: money.baseCurrency,
        rates: money.rates,
      });
      spent += money.convert(spentMinor, budget.currency) ?? 0;
      budgeted += money.convert(budget.amountMinor, budget.currency) ?? 0;
      const ratio = budget.amountMinor > 0 ? spentMinor / budget.amountMinor : 0;
      if (ratio >= 1) {
        attention += 1;
        over += 1;
      } else if (ratio >= 0.8) {
        attention += 1;
      }
    }
    return { spent, remaining: budgeted - spent, attention, over, count: activeBudgets.length };
  }, [activeBudgets, data?.transactions, data?.wallets, money]);
  const selected = data?.budgets.find((budget) => budget.id === editor.id);

  const setArchived = async (budget: Budget, isArchived: boolean) => {
    if (!user) return;
    setUpdatingId(budget.id);
    try {
      await setBudgetArchived(user.id, budget.id, isArchived);
      toast.success(t(isArchived ? 'budgets.archived' : 'budgets.restored'));
      setArchiveTarget(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setUpdatingId(undefined);
    }
  };

  if (!user) return null;

  const renderCard = (budget: Budget, index: number) => {
    const category = data?.categories.find((item) => item.id === budget.categoryId);
    const wallet = data?.wallets.find((item) => item.id === budget.walletId);
    const spentMinor = calculateBudgetSpentMinor(
      budget,
      data?.transactions ?? [],
      data?.wallets ?? [],
      {
        baseCurrency: money.baseCurrency,
        rates: money.rates,
      },
    );
    const remainingMinor = budget.amountMinor - spentMinor;
    const exactPercent = budget.amountMinor > 0 ? (spentMinor / budget.amountMinor) * 100 : 0;
    const percent = Math.round(exactPercent);
    const progress = Math.max(0, Math.min(100, exactPercent));
    const isOver = spentMinor >= budget.amountMinor;
    const isNear = !isOver && spentMinor >= budget.amountMinor * 0.8;
    const range = getBudgetDateRange(budget);

    return (
      <PlanningItem key={budget.id} itemKey={budget.id} index={index}>
        <Card className="h-full min-w-0 p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
              <ChartPie className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="min-w-0 break-words text-base font-semibold text-content">
                  {budget.name}
                </h2>
                {budget.isArchived && <Badge size="sm">{t('budgets.archivedStatus')}</Badge>}
                {!budget.isArchived && isOver && (
                  <Badge variant="danger" size="sm" dot>
                    {t('budgets.overBudget')}
                  </Badge>
                )}
                {!budget.isArchived && isNear && (
                  <Badge variant="warning" size="sm" dot>
                    {t('budgets.nearLimit')}
                  </Badge>
                )}
              </div>
              <p className="mt-1 break-words text-xs leading-5 text-content-muted">
                {category
                  ? categoryLabel(category, data?.categories ?? [], t)
                  : t('budgets.allCategories')}
                {' · '}
                {money.formatDate(`${range.start}T12:00:00`, { dateStyle: 'medium' })}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-content-muted">{t('budgets.spent')}</p>
              <Money
                amountMinor={spentMinor}
                currency={budget.currency}
                className="mt-1 max-w-full text-2xl font-bold text-content [overflow-wrap:anywhere]"
              />
            </div>
            <div className="text-right">
              <p className="text-xs text-content-muted">{t('budgets.ofBudget')}</p>
              <Money
                amountMinor={budget.amountMinor}
                currency={budget.currency}
                className="mt-1 text-sm font-semibold text-content"
              />
            </div>
          </div>

          <div
            role="progressbar"
            aria-label={t('budgets.progressLabel', { name: budget.name })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            aria-valuetext={t('budgets.progressValue', { percent })}
            className={cn(
              'mt-4 h-3 overflow-hidden rounded-pill bg-surface-muted ring-1 ring-inset ring-line/60',
              (isOver || isNear) && 'ring-warning-500/20',
            )}
          >
            <motion.div
              initial={reduceMotion ? false : { width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: reduceMotion ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                'h-full rounded-pill',
                isOver ? 'bg-expense-500' : isNear ? 'bg-warning-500' : 'bg-income-500',
              )}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold tabular-nums text-content-muted">
              {t('budgets.percentUsed', { percent })}
            </span>
            <span
              className={cn(
                'font-semibold',
                remainingMinor < 0
                  ? 'text-expense-700 dark:text-expense-400'
                  : 'text-content-muted',
              )}
            >
              {t('budgets.remaining')}:{' '}
              <Money amountMinor={remainingMinor} currency={budget.currency} animate={false} />
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-content-muted">
            {wallet && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <WalletIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{walletLabel(wallet, t)}</span>
              </span>
            )}
            {(isOver || isNear) && !budget.isArchived && (
              <span className="inline-flex items-center gap-1.5 font-medium text-warning-700 dark:text-warning-300">
                <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t(isOver ? 'budgets.overBudgetHint' : 'budgets.nearLimitHint')}
              </span>
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Pencil className="h-4 w-4" />}
              aria-label={t('budgets.editItem', { name: budget.name })}
              onClick={() => setEditor({ open: true, id: budget.id })}
            >
              {t('budgets.edit')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              loading={updatingId === budget.id}
              leftIcon={
                budget.isArchived ? (
                  <RotateCcw className="h-4 w-4" />
                ) : (
                  <Archive className="h-4 w-4" />
                )
              }
              onClick={() =>
                budget.isArchived ? void setArchived(budget, false) : setArchiveTarget(budget)
              }
            >
              {t(budget.isArchived ? 'budgets.restore' : 'budgets.archive')}
            </Button>
          </div>
        </Card>
      </PlanningItem>
    );
  };

  return (
    <>
      <PlanningShell
        title={t('budgets.title')}
        description={t('budgets.description')}
        eyebrow={t('budgets.eyebrow')}
        embedded={embedded}
        actions={
          <Button
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setEditor({ open: true })}
          >
            {t('budgets.create')}
          </Button>
        }
      >
        <StatGrid className="mb-4">
          <StatCard
            label={t('budgets.summary.active')}
            icon={ChartPie}
            tone="brand"
            value={String(summary.count)}
            hint={t('budgets.summary.activeHint')}
            info={t('budgets.summary.activeInfo')}
          />
          <StatCard
            label={t('budgets.summary.spent')}
            icon={WalletIcon}
            tone="sky"
            value={<Money amountMinor={summary.spent} />}
            hint={t('budgets.summary.spentHint')}
            info={t('budgets.summary.spentInfo')}
          />
          <StatCard
            label={t('budgets.summary.remaining')}
            icon={PiggyBank}
            tone="emerald"
            value={<Money amountMinor={summary.remaining} />}
            hint={t('budgets.summary.remainingHint')}
            info={t('budgets.summary.remainingInfo')}
          />
          <StatCard
            label={t('budgets.summary.attention')}
            icon={TriangleAlert}
            tone={summary.over > 0 ? 'danger' : 'warning'}
            alert={summary.over > 0}
            value={String(summary.attention)}
            hint={t(
              summary.over > 0
                ? 'budgets.summary.attentionOver'
                : summary.attention > 0
                  ? 'budgets.summary.attentionHint'
                  : 'budgets.summary.attentionEmpty',
              { count: summary.over > 0 ? summary.over : summary.attention },
            )}
            info={t('budgets.summary.attentionInfo')}
          />
        </StatGrid>

        <Tabs<BudgetFilter>
          value={filter}
          onChange={setFilter}
          aria-label={t('budgets.filterLabel')}
          items={[
            {
              value: 'active',
              label: `${t('budgets.filters.active')} (${activeBudgets.length})`,
              content: (
                <PlanningCollection
                  label={t('budgets.activeLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
            {
              value: 'archived',
              label: `${t('budgets.filters.archived')} (${archivedBudgets.length})`,
              content: (
                <PlanningCollection
                  label={t('budgets.archivedLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
          ]}
        />
        {data === undefined ? (
          <PlanningLoading label={t('budgets.loading')} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ChartPie}
            title={t(filter === 'active' ? 'budgets.emptyTitle' : 'budgets.archivedEmptyTitle')}
            description={t(
              filter === 'active' ? 'budgets.emptyDescription' : 'budgets.archivedEmptyDescription',
            )}
            action={
              filter === 'active' ? (
                <Button onClick={() => setEditor({ open: true })}>{t('budgets.create')}</Button>
              ) : undefined
            }
          />
        ) : null}
      </PlanningShell>

      {data === undefined ? (
        editor.open && <BudgetFormLoading open onClose={() => setEditor({ open: false })} />
      ) : (
        <BudgetForm
          key={editor.id ?? 'new'}
          open={editor.open}
          wallets={data.wallets}
          categories={data.categories}
          {...(selected ? { existing: selected } : {})}
          onClose={() => setEditor({ open: false })}
        />
      )}

      <ConfirmDialog
        open={archiveTarget !== undefined}
        onClose={() => setArchiveTarget(undefined)}
        onConfirm={() => archiveTarget && void setArchived(archiveTarget, true)}
        title={t('budgets.archiveTitle')}
        description={t('budgets.archiveDescription')}
        confirmLabel={t('budgets.archive')}
        loading={archiveTarget ? updatingId === archiveTarget.id : false}
      />
    </>
  );
}
