import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRightLeft,
  CalendarClock,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Money } from '@/components/ui/Money';
import { Tabs } from '@/components/ui/Tabs';
import { db } from '@/db';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import {
  deleteRecurring,
  runDueRecurringTransactions,
  setRecurringStatus,
} from '@/lib/recurring-service';
import { useAuthStore } from '@/store/authStore';
import type { Category, RecurringTransaction, Wallet } from '@/types';
import { PlanningCollection, PlanningItem } from '@/features/planning-shared/PlanningCollection';
import { PlanningLoading, PlanningShell } from '@/features/planning-shared/PlanningShell';
import { categoryLabel, walletLabel } from '@/features/planning-shared/planning-utils';
import { RecurringForm, RecurringFormLoading } from './RecurringForm';

interface RecurringData {
  recurring: RecurringTransaction[];
  wallets: Wallet[];
  categories: Category[];
}

type StatusFilter = 'all' | 'active' | 'paused';

export default function RecurringPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [editor, setEditor] = useState<{ open: boolean; id?: string }>({ open: false });
  const [deleteTarget, setDeleteTarget] = useState<RecurringTransaction>();
  const [deleting, setDeleting] = useState(false);
  const [statusId, setStatusId] = useState<string>();
  const [running, setRunning] = useState(false);
  useDocumentTitle(t('recurring.title'));

  const data = useLiveQuery<RecurringData | undefined>(async () => {
    if (!user) return undefined;
    const [recurring, wallets, categories] = await Promise.all([
      db.recurringTransactions
        .where('userId')
        .equals(user.id)
        .filter((item) => !item.deletedAt)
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
    ]);
    recurring.sort((left, right) => {
      if (left.status !== right.status) return left.status === 'active' ? -1 : 1;
      return left.nextRunDate.localeCompare(right.nextRunDate);
    });
    return { recurring, wallets, categories };
  }, [user?.id]);

  const selected = data?.recurring.find((item) => item.id === editor.id);
  const filtered = useMemo(
    () => (data?.recurring ?? []).filter((item) => filter === 'all' || item.status === filter),
    [data?.recurring, filter],
  );
  const counts = useMemo(
    () => ({
      all: data?.recurring.length ?? 0,
      active: data?.recurring.filter((item) => item.status === 'active').length ?? 0,
      paused: data?.recurring.filter((item) => item.status === 'paused').length ?? 0,
    }),
    [data?.recurring],
  );

  const changeStatus = async (item: RecurringTransaction) => {
    if (!user) return;
    setStatusId(item.id);
    try {
      const status = item.status === 'active' ? 'paused' : 'active';
      await setRecurringStatus(user.id, item.id, status);
      toast.success(t(status === 'paused' ? 'recurring.paused' : 'recurring.resumed'));
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setStatusId(undefined);
    }
  };

  const confirmDelete = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteRecurring(user.id, deleteTarget.id);
      toast.success(t('recurring.deleted'));
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setDeleting(false);
    }
  };

  const runDue = async () => {
    if (!user) return;
    setRunning(true);
    try {
      const generated = await runDueRecurringTransactions(user.id, {
        baseCurrency: money.baseCurrency,
        rates: money.rates,
      });
      if (generated > 0) toast.success(t('recurring.runSuccess', { count: generated }));
      else toast.info(t('recurring.runNothingDue'));
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setRunning(false);
    }
  };

  if (!user) return null;

  const renderCard = (item: RecurringTransaction, index: number) => {
    const wallet = data?.wallets.find((entry) => entry.id === item.walletId);
    const destination = data?.wallets.find((entry) => entry.id === item.destinationWalletId);
    const category = data?.categories.find((entry) => entry.id === item.categoryId);
    const TypeIcon =
      item.type === 'transfer'
        ? ArrowRightLeft
        : item.type === 'income'
          ? TrendingUp
          : TrendingDown;
    const description =
      item.type === 'transfer'
        ? `${wallet ? walletLabel(wallet, t) : t('recurring.unknownWallet')} → ${
            destination ? walletLabel(destination, t) : t('recurring.unknownWallet')
          }`
        : category
          ? categoryLabel(category, data?.categories ?? [], t)
          : t('recurring.uncategorized');
    const itemName = item.note || description;

    return (
      <PlanningItem key={item.id} itemKey={item.id} index={index}>
        <Card className="h-full min-w-0 p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                item.type === 'income'
                  ? 'bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300'
                  : item.type === 'transfer'
                    ? 'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300'
                    : 'bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300'
              }`}
            >
              <TypeIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="min-w-0 break-words text-base font-semibold text-content">
                  {description}
                </h2>
                <Badge variant={item.status === 'active' ? 'success' : 'neutral'} size="sm" dot>
                  {t(`recurring.statuses.${item.status}`)}
                </Badge>
              </div>
              <p className="mt-1 break-words text-xs leading-5 text-content-muted">
                {t('recurring.schedule', {
                  frequency: t(`recurring.frequencies.${item.frequency}`),
                  interval: item.interval,
                })}
                {item.autoPost ? ` · ${t('recurring.autoPostShort')}` : ''}
              </p>
            </div>
            <Money
              amountMinor={item.amountMinor}
              currency={item.currency}
              showPositiveSign={item.type === 'income'}
              className="min-w-0 max-w-[45%] text-right font-bold text-content [overflow-wrap:anywhere]"
            />
          </div>

          {item.note && (
            <p className="mt-4 line-clamp-2 break-words text-sm leading-6 text-content-muted">
              {item.note}
            </p>
          )}

          <dl className="mt-5 grid gap-3 rounded-2xl bg-surface-muted/70 p-4 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-xs text-content-muted">{t('recurring.nextRun')}</dt>
              <dd className="mt-1 flex items-center gap-1.5 font-semibold text-content">
                <CalendarClock className="h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  {money.formatDate(`${item.nextRunDate}T12:00:00`)}
                </span>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-content-muted">{t('recurring.lastRun')}</dt>
              <dd className="mt-1 break-words font-semibold text-content">
                {item.lastRunDate
                  ? money.formatDate(`${item.lastRunDate}T12:00:00`)
                  : t('recurring.neverRun')}
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={statusId === item.id}
              leftIcon={
                item.status === 'active' ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )
              }
              onClick={() => void changeStatus(item)}
            >
              {t(item.status === 'active' ? 'recurring.pause' : 'recurring.resume')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Pencil className="h-4 w-4" />}
              aria-label={t('recurring.editItem', { name: itemName })}
              onClick={() => setEditor({ open: true, id: item.id })}
            >
              {t('recurring.edit')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-expense-700 hover:bg-expense-50 dark:text-expense-400 dark:hover:bg-expense-500/10"
              leftIcon={<Trash2 className="h-4 w-4" />}
              aria-label={t('recurring.deleteItem', { name: itemName })}
              onClick={() => setDeleteTarget(item)}
            >
              {t('recurring.delete')}
            </Button>
          </div>
        </Card>
      </PlanningItem>
    );
  };

  const empty = filtered.length === 0 && data !== undefined;

  return (
    <>
      <PlanningShell
        title={t('recurring.title')}
        description={t('recurring.description')}
        eyebrow={t('recurring.eyebrow')}
        embedded={embedded}
        actions={
          <>
            <Button
              variant="secondary"
              leftIcon={<Play className="h-4 w-4" aria-hidden="true" />}
              loading={running}
              disabled={counts.active === 0}
              onClick={() => void runDue()}
            >
              {t('recurring.runDue')}
            </Button>
            <Button
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setEditor({ open: true })}
            >
              {t('recurring.create')}
            </Button>
          </>
        }
      >
        <Tabs<StatusFilter>
          value={filter}
          onChange={setFilter}
          aria-label={t('recurring.filterLabel')}
          items={[
            {
              value: 'all',
              label: `${t('recurring.filters.all')} (${counts.all})`,
              content: (
                <PlanningCollection
                  label={t('recurring.listLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
            {
              value: 'active',
              label: `${t('recurring.filters.active')} (${counts.active})`,
              content: (
                <PlanningCollection
                  label={t('recurring.activeLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
            {
              value: 'paused',
              label: `${t('recurring.filters.paused')} (${counts.paused})`,
              content: (
                <PlanningCollection
                  label={t('recurring.pausedLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
          ]}
        />

        {data === undefined ? (
          <PlanningLoading label={t('recurring.loading')} />
        ) : empty ? (
          <EmptyState
            icon={Repeat2}
            title={t(counts.all === 0 ? 'recurring.emptyTitle' : 'recurring.filteredEmptyTitle')}
            description={t(
              counts.all === 0
                ? 'recurring.emptyDescription'
                : 'recurring.filteredEmptyDescription',
            )}
            action={
              counts.all === 0 ? (
                <Button onClick={() => setEditor({ open: true })}>{t('recurring.create')}</Button>
              ) : (
                <Button variant="secondary" onClick={() => setFilter('all')}>
                  {t('recurring.showAll')}
                </Button>
              )
            }
          />
        ) : null}
      </PlanningShell>

      {data === undefined ? (
        editor.open && <RecurringFormLoading open onClose={() => setEditor({ open: false })} />
      ) : (
        <RecurringForm
          key={editor.id ?? 'new'}
          open={editor.open}
          wallets={data.wallets}
          categories={data.categories}
          {...(selected ? { existing: selected } : {})}
          onClose={() => setEditor({ open: false })}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== undefined}
        onClose={() => setDeleteTarget(undefined)}
        onConfirm={() => void confirmDelete()}
        title={t('recurring.deleteTitle')}
        description={t('recurring.deleteDescription')}
        confirmLabel={t('recurring.delete')}
        loading={deleting}
      />
    </>
  );
}
