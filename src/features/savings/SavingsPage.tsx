import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { PiggyBank, Plus, Target, TrendingUp, Wallet as WalletIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { Tabs } from '@/components/ui/Tabs';
import { db } from '@/db';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import { calculateSavingsGoalCurrentMinor } from '@/lib/balances';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { deleteGoalContribution, setSavingsGoalStatus } from '@/lib/savings-service';
import { useAuthStore } from '@/store/authStore';
import type { SavingsGoal, SavingsGoalContribution, SavingsGoalStatus, Wallet } from '@/types';
import { PlanningCollection, PlanningItem } from '@/features/planning-shared/PlanningCollection';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import { PlanningLoading, PlanningShell } from '@/features/planning-shared/PlanningShell';
import { ContributionForm } from './ContributionForm';
import { SavingsGoalCard } from './SavingsGoalCard';
import { SavingsGoalForm } from './SavingsGoalForm';

interface SavingsData {
  goals: SavingsGoal[];
  contributions: SavingsGoalContribution[];
  wallets: Wallet[];
}

type GoalFilter = 'active' | 'completed' | 'archived';
type StatusAction = { kind: 'archive' | 'complete'; goal: SavingsGoal };

export default function SavingsPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [filter, setFilter] = useState<GoalFilter>('active');
  const [editor, setEditor] = useState<{ open: boolean; id?: string }>({ open: false });
  const [contributionGoalId, setContributionGoalId] = useState<string>();
  const [contributionOpen, setContributionOpen] = useState(false);
  const [statusAction, setStatusAction] = useState<StatusAction>();
  const [deleteTarget, setDeleteTarget] = useState<SavingsGoalContribution>();
  const [updatingId, setUpdatingId] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  useDocumentTitle(t('savings.title'));

  const data = useLiveQuery<SavingsData | undefined>(async () => {
    if (!user) return undefined;
    const [goals, contributions, wallets] = await Promise.all([
      db.savingsGoals
        .where('userId')
        .equals(user.id)
        .filter((goal) => !goal.deletedAt)
        .toArray(),
      db.savingsGoalContributions
        .where('userId')
        .equals(user.id)
        .filter((contribution) => !contribution.deletedAt)
        .toArray(),
      db.wallets
        .where('userId')
        .equals(user.id)
        .filter((wallet) => !wallet.deletedAt)
        .toArray(),
    ]);
    const statusOrder: Record<SavingsGoalStatus, number> = { active: 0, completed: 1, archived: 2 };
    goals.sort(
      (left, right) =>
        statusOrder[left.status] - statusOrder[right.status] ||
        (left.targetDate || '9999-12-31').localeCompare(right.targetDate || '9999-12-31') ||
        left.name.localeCompare(right.name),
    );
    contributions.sort((left, right) => right.contributedAt.localeCompare(left.contributedAt));
    return { goals, contributions, wallets };
  }, [user?.id]);

  const contributionsByGoal = useMemo(() => {
    const grouped = new Map<string, SavingsGoalContribution[]>();
    for (const contribution of data?.contributions ?? []) {
      const list = grouped.get(contribution.goalId) ?? [];
      list.push(contribution);
      grouped.set(contribution.goalId, list);
    }
    return grouped;
  }, [data?.contributions]);
  const counts = useMemo(
    () => ({
      active: data?.goals.filter((goal) => goal.status === 'active').length ?? 0,
      completed: data?.goals.filter((goal) => goal.status === 'completed').length ?? 0,
      archived: data?.goals.filter((goal) => goal.status === 'archived').length ?? 0,
    }),
    [data?.goals],
  );
  const filtered = (data?.goals ?? []).filter((goal) => goal.status === filter);
  const summary = useMemo(() => {
    const active = (data?.goals ?? []).filter((goal) => goal.status === 'active');
    let target = 0;
    let saved = 0;
    for (const goal of active) {
      target += money.convert(goal.targetAmountMinor, goal.currency) ?? 0;
      const contributions = contributionsByGoal.get(goal.id) ?? [];
      saved +=
        money.convert(calculateSavingsGoalCurrentMinor(goal, contributions), goal.currency) ?? 0;
    }
    return { count: active.length, target, saved };
  }, [contributionsByGoal, data?.goals, money]);
  const selected = data?.goals.find((goal) => goal.id === editor.id);
  const contributionGoal = data?.goals.find((goal) => goal.id === contributionGoalId);

  const changeStatus = async (goal: SavingsGoal, status: SavingsGoalStatus) => {
    if (!user) return;
    setUpdatingId(goal.id);
    try {
      await setSavingsGoalStatus(user.id, goal.id, status);
      toast.success(t(`savings.statusChanged.${status}`));
      setStatusAction(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setUpdatingId(undefined);
    }
  };

  const confirmDeleteContribution = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteGoalContribution(user.id, deleteTarget.id);
      toast.success(t('savings.contributionDeleted'));
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setDeleting(false);
    }
  };

  if (!user) return null;

  const renderCard = (goal: SavingsGoal, index: number) => {
    const contributions = contributionsByGoal.get(goal.id) ?? [];
    const currentAmountMinor = calculateSavingsGoalCurrentMinor(goal, contributions);
    return (
      <PlanningItem key={goal.id} itemKey={goal.id} index={index}>
        <SavingsGoalCard
          goal={goal}
          currentAmountMinor={currentAmountMinor}
          contributions={contributions}
          wallets={data?.wallets ?? []}
          updating={updatingId === goal.id}
          onEdit={() => setEditor({ open: true, id: goal.id })}
          onAddContribution={() => {
            setContributionGoalId(goal.id);
            setContributionOpen(true);
          }}
          onArchive={() => setStatusAction({ kind: 'archive', goal })}
          onComplete={() => setStatusAction({ kind: 'complete', goal })}
          onReopen={() => void changeStatus(goal, 'active')}
          onRestore={() => void changeStatus(goal, 'active')}
          onDeleteContribution={setDeleteTarget}
        />
      </PlanningItem>
    );
  };

  return (
    <>
      <PlanningShell
        title={t('savings.title')}
        description={t('savings.description')}
        eyebrow={t('savings.eyebrow')}
        embedded={embedded}
        actions={
          <Button
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setEditor({ open: true })}
          >
            {t('savings.create')}
          </Button>
        }
      >
        <StatGrid className="mb-4">
          <StatCard
            label={t('savings.summary.active')}
            icon={PiggyBank}
            tone="brand"
            value={String(summary.count)}
            hint={t('savings.summary.activeHint')}
            info={t('savings.summary.activeInfo')}
          />
          <StatCard
            label={t('savings.summary.completed')}
            icon={TrendingUp}
            tone="income"
            value={String(counts.completed)}
            hint={t('savings.summary.completedHint')}
            info={t('savings.summary.completedInfo')}
          />
          <StatCard
            label={t('savings.summary.target')}
            icon={Target}
            tone="sky"
            value={<Money amountMinor={summary.target} />}
            hint={t('savings.summary.targetHint')}
            info={t('savings.summary.targetInfo')}
          />
          <StatCard
            label={t('savings.summary.saved')}
            icon={WalletIcon}
            tone="emerald"
            value={<Money amountMinor={summary.saved} />}
            hint={t('savings.summary.savedHint')}
            info={t('savings.summary.savedInfo')}
          />
        </StatGrid>

        <Tabs<GoalFilter>
          value={filter}
          onChange={setFilter}
          aria-label={t('savings.filterLabel')}
          items={[
            {
              value: 'active',
              label: `${t('savings.filters.active')} (${counts.active})`,
              content: (
                <PlanningCollection
                  label={t('savings.activeLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
            {
              value: 'completed',
              label: `${t('savings.filters.completed')} (${counts.completed})`,
              content: (
                <PlanningCollection
                  label={t('savings.completedLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
            {
              value: 'archived',
              label: `${t('savings.filters.archived')} (${counts.archived})`,
              content: (
                <PlanningCollection
                  label={t('savings.archivedLabel')}
                  className="grid gap-4 md:grid-cols-2"
                >
                  {filtered.map(renderCard)}
                </PlanningCollection>
              ),
            },
          ]}
        />
        {data === undefined ? (
          <PlanningLoading label={t('savings.loading')} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={PiggyBank}
            title={t(
              filter === 'active'
                ? 'savings.emptyTitle'
                : filter === 'completed'
                  ? 'savings.completedEmptyTitle'
                  : 'savings.archivedEmptyTitle',
            )}
            description={t(
              filter === 'active'
                ? 'savings.emptyDescription'
                : filter === 'completed'
                  ? 'savings.completedEmptyDescription'
                  : 'savings.archivedEmptyDescription',
            )}
            action={
              filter === 'active' ? (
                <Button onClick={() => setEditor({ open: true })}>{t('savings.create')}</Button>
              ) : undefined
            }
          />
        ) : null}
      </PlanningShell>

      {data === undefined ? (
        editor.open && (
          <PlanningEditor
            open
            onClose={() => setEditor({ open: false })}
            title={t('savings.createTitle')}
            description={t('savings.editorDescription')}
          >
            <div className="space-y-4" aria-label={t('common.loading')}>
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-40 w-full rounded-2xl" />
            </div>
          </PlanningEditor>
        )
      ) : (
        <SavingsGoalForm
          key={editor.id ?? 'new'}
          open={editor.open}
          wallets={data.wallets}
          contributionCount={selected ? (contributionsByGoal.get(selected.id)?.length ?? 0) : 0}
          {...(selected ? { existing: selected } : {})}
          onClose={() => setEditor({ open: false })}
        />
      )}

      {contributionGoal && (
        <ContributionForm
          key={contributionGoal.id}
          open={contributionOpen}
          goal={contributionGoal}
          onClose={() => setContributionOpen(false)}
        />
      )}

      <ConfirmDialog
        open={statusAction !== undefined}
        onClose={() => setStatusAction(undefined)}
        onConfirm={() =>
          statusAction &&
          void changeStatus(
            statusAction.goal,
            statusAction.kind === 'archive' ? 'archived' : 'completed',
          )
        }
        title={t(
          statusAction?.kind === 'archive' ? 'savings.archiveTitle' : 'savings.completeTitle',
        )}
        description={t(
          statusAction?.kind === 'archive'
            ? 'savings.archiveDescription'
            : 'savings.completeDescription',
        )}
        confirmLabel={t(statusAction?.kind === 'archive' ? 'savings.archive' : 'savings.complete')}
        loading={statusAction ? updatingId === statusAction.goal.id : false}
      />

      <ConfirmDialog
        open={deleteTarget !== undefined}
        onClose={() => setDeleteTarget(undefined)}
        onConfirm={() => void confirmDeleteContribution()}
        title={t('savings.deleteContributionTitle')}
        description={t('savings.deleteContributionDescription')}
        confirmLabel={t('savings.deleteContributionAction')}
        loading={deleting}
      />
    </>
  );
}
