import { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Archive,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  EllipsisVertical,
  Merge,
  Pencil,
  Plus,
  RotateCcw,
  WalletCards,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Money } from '@/components/ui/Money';
import { ResponsiveDialog } from '@/components/ui/ResponsiveDialog';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { db } from '@/db';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import { calculateWalletBalances } from '@/lib/balances';
import { getDefaultLabel } from '@/lib/defaults';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { mergeWallets, reorderWallet, setWalletArchived } from '@/lib/wallet-service';
import { useAuthStore } from '@/store/authStore';
import type { Transaction, Wallet } from '@/types';
import { FinanceIcon } from '@/features/finance-shared/FinanceVisuals';
import { TransactionEditor } from '@/features/transactions/TransactionEditor';
import { WalletEditor } from './WalletEditor';

export default function WalletsPage() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const { convert, displayCurrency } = useMoney();
  const reduceMotion = useReducedMotion();
  const [creating, setCreating] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet>();
  const [archiveTarget, setArchiveTarget] = useState<Wallet>();
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [moving, setMoving] = useState<{ id: string; direction: -1 | 1 }>();
  const [detailsOpen, setDetailsOpen] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false,
  );
  const [actionsWallet, setActionsWallet] = useState<Wallet>();
  const [transferWallet, setTransferWallet] = useState<Wallet>();
  const [mergeWallet, setMergeWallet] = useState<Wallet>();
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeLoading, setMergeLoading] = useState(false);

  useDocumentTitle(t('navigation.wallets'));

  const wallets = useLiveQuery<Wallet[]>(async () => {
    if (!user) return [];
    return db.wallets
      .where('userId')
      .equals(user.id)
      .filter((wallet) => !wallet.deletedAt)
      .sortBy('sortOrder');
  }, [user?.id]);
  const transactions = useLiveQuery<Transaction[]>(async () => {
    if (!user) return [];
    return db.transactions.where('userId').equals(user.id).toArray();
  }, [user?.id]);

  const walletList = useMemo(() => wallets ?? [], [wallets]);
  const transactionList = useMemo(() => transactions ?? [], [transactions]);
  const balances = useMemo(
    () => calculateWalletBalances(walletList, transactionList),
    [walletList, transactionList],
  );
  const walletsWithTransactions = useMemo(() => {
    const ids = new Set(transactionList.map((transaction) => transaction.walletId));
    return ids;
  }, [transactionList]);
  const convertedTotal = useMemo(() => {
    let total = 0;
    for (const wallet of walletList) {
      if (wallet.isArchived) continue;
      const converted = convert(balances.get(wallet.id) ?? 0, wallet.currency);
      if (converted == null) return null;
      total += converted;
    }
    return total;
  }, [balances, convert, walletList]);
  const activeCount = walletList.filter((wallet) => !wallet.isArchived).length;
  const archivedCount = walletList.length - activeCount;
  const editorOpen = creating || editingWallet !== undefined;
  const mergeCandidates = useMemo(
    () =>
      mergeWallet
        ? walletList.filter(
            (wallet) =>
              wallet.id !== mergeWallet.id &&
              !wallet.isArchived &&
              wallet.currency === mergeWallet.currency,
          )
        : [],
    [mergeWallet, walletList],
  );

  const moveWallet = async (wallet: Wallet, direction: -1 | 1) => {
    if (!user) return;
    setMoving({ id: wallet.id, direction });
    try {
      await reorderWallet(user.id, wallet.id, direction);
      toast.success(t('wallets.reordered'));
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setMoving(undefined);
    }
  };

  const confirmWalletStatus = async () => {
    if (!user || !archiveTarget) return;
    const nextArchived = !archiveTarget.isArchived;
    setArchiveLoading(true);
    try {
      await setWalletArchived(user.id, archiveTarget.id, nextArchived);
      toast.success(t(nextArchived ? 'wallets.archived' : 'wallets.restored'));
      setArchiveTarget(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setArchiveLoading(false);
    }
  };

  const openMerge = (wallet: Wallet) => {
    const firstTarget = walletList.find(
      (item) => item.id !== wallet.id && !item.isArchived && item.currency === wallet.currency,
    );
    setMergeWallet(wallet);
    setMergeTargetId(firstTarget?.id ?? '');
    setActionsWallet(undefined);
  };

  const confirmMerge = async () => {
    if (!user || !mergeWallet || !mergeTargetId) return;
    setMergeLoading(true);
    try {
      await mergeWallets(user.id, mergeWallet.id, mergeTargetId);
      toast.success(t('wallets.merged'));
      setMergeWallet(undefined);
      setMergeTargetId('');
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setMergeLoading(false);
    }
  };

  if (!user) return null;

  const actionsLabel = actionsWallet ? getDefaultLabel(actionsWallet.name, t) : '';
  const actionsIndex = actionsWallet
    ? walletList.findIndex((wallet) => wallet.id === actionsWallet.id)
    : -1;

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <header className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-title text-content">{t('navigation.wallets')}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
            {t('wallets.description')}
          </p>
        </div>
        <Button
          className="w-full sm:w-auto"
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setCreating(true)}
        >
          {t('wallets.addWallet')}
        </Button>
      </header>

      <Card className="mb-4 min-w-0 overflow-hidden border-transparent bg-primary-gradient text-white shadow-soft sm:mb-6">
        <div className="relative p-5 sm:p-6">
          <div
            className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-white/10 blur-2xl"
            aria-hidden="true"
          />
          <p className="relative text-xs font-semibold uppercase tracking-[0.16em] text-white/75">
            {t('wallets.totalBalance')}
          </p>
          <div className="relative mt-2 min-w-0 break-words text-2xl font-bold tracking-tight sm:text-3xl">
            {convertedTotal == null ? (
              <span aria-label={t('wallets.totalUnavailable')}>—</span>
            ) : (
              <Money
                amountMinor={convertedTotal}
                currency={displayCurrency}
                className="max-w-full break-words"
              />
            )}
          </div>
          <p className="relative mt-2 text-sm text-white/75">
            {t('wallets.walletCount', { count: activeCount })}
            {archivedCount > 0 && ` · ${t('wallets.archivedCount', { count: archivedCount })}`}
          </p>
        </div>
      </Card>

      {wallets === undefined ? (
        <div className="space-y-3" role="status" aria-label={t('common.loading')}>
          <Skeleton className="h-14 rounded-2xl" />
          <Skeleton className="h-14 rounded-2xl" />
        </div>
      ) : walletList.length === 0 ? (
        <EmptyState
          icon={WalletCards}
          title={t('wallets.emptyTitle')}
          description={t('wallets.emptyDescription')}
          action={
            <Button
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setCreating(true)}
            >
              {t('wallets.addWallet')}
            </Button>
          }
        />
      ) : (
        <Card className="min-w-0 overflow-hidden">
          <button
            type="button"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((current) => !current)}
            className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500"
          >
            <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-content">
              <WalletCards
                className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-300"
                aria-hidden="true"
              />
              <span className="truncate">{t('wallets.detailsTitle')}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-content-muted">
              {t('wallets.walletCount', { count: walletList.length })}
              {detailsOpen ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
          </button>
          <AnimatePresence initial={false}>
            {detailsOpen && (
              <motion.div
                key="wallet-details"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <ul className="divide-y divide-line-subtle border-t border-line-subtle">
                  {walletList.map((wallet) => {
                    const label = getDefaultLabel(wallet.name, t);
                    return (
                      <li key={wallet.id} className="flex min-w-0 items-center gap-3 px-4 py-2.5">
                        <FinanceIcon name={wallet.icon} color={wallet.color} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-content">{label}</p>
                          <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-content-muted">
                            <span className="truncate">
                              {t(`wallets.types.${wallet.type}`)} · {wallet.currency}
                            </span>
                            {wallet.isArchived && (
                              <Badge variant="neutral" size="sm">
                                {t('wallets.archived')}
                              </Badge>
                            )}
                          </p>
                        </div>
                        <Money
                          amountMinor={balances.get(wallet.id) ?? 0}
                          currency={wallet.currency}
                          convert={false}
                          className="max-w-[42%] shrink-0 text-right text-sm font-semibold tabular-nums text-content [overflow-wrap:anywhere]"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('wallets.actionsLabel', { name: label })}
                          disabled={archiveLoading || moving !== undefined}
                          onClick={() => setActionsWallet(wallet)}
                        >
                          <EllipsisVertical className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      )}

      <ResponsiveDialog
        open={actionsWallet !== undefined}
        onClose={() => setActionsWallet(undefined)}
        title={actionsLabel}
      >
        <div className="grid gap-2">
          <Button
            variant="secondary"
            fullWidth
            leftIcon={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
            disabled={actionsWallet?.isArchived}
            onClick={() => {
              setTransferWallet(actionsWallet);
              setActionsWallet(undefined);
            }}
          >
            {t('wallets.transfer')}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
            onClick={() => {
              if (actionsWallet) setEditingWallet(actionsWallet);
              setActionsWallet(undefined);
            }}
          >
            {t('wallets.editAction')}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              leftIcon={<ChevronUp className="h-4 w-4" aria-hidden="true" />}
              disabled={actionsIndex <= 0}
              onClick={() => {
                if (actionsWallet) void moveWallet(actionsWallet, -1);
                setActionsWallet(undefined);
              }}
            >
              {t('wallets.moveUpShort')}
            </Button>
            <Button
              variant="secondary"
              leftIcon={<ChevronDown className="h-4 w-4" aria-hidden="true" />}
              disabled={actionsIndex < 0 || actionsIndex >= walletList.length - 1}
              onClick={() => {
                if (actionsWallet) void moveWallet(actionsWallet, 1);
                setActionsWallet(undefined);
              }}
            >
              {t('wallets.moveDownShort')}
            </Button>
          </div>
          <Button
            variant="secondary"
            fullWidth
            leftIcon={<Merge className="h-4 w-4" aria-hidden="true" />}
            disabled={actionsWallet?.isArchived}
            onClick={() => {
              if (actionsWallet) openMerge(actionsWallet);
            }}
          >
            {t('wallets.mergeAction')}
          </Button>
          <Button
            variant="danger"
            fullWidth
            leftIcon={
              actionsWallet?.isArchived ? (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Archive className="h-4 w-4" aria-hidden="true" />
              )
            }
            onClick={() => {
              setArchiveTarget(actionsWallet);
              setActionsWallet(undefined);
            }}
          >
            {t(actionsWallet?.isArchived ? 'wallets.restoreAction' : 'wallets.archiveAction')}
          </Button>
        </div>
      </ResponsiveDialog>

      <ResponsiveDialog
        open={mergeWallet !== undefined}
        onClose={() => {
          if (!mergeLoading) {
            setMergeWallet(undefined);
            setMergeTargetId('');
          }
        }}
        title={t('wallets.mergeTitle', {
          name: mergeWallet ? getDefaultLabel(mergeWallet.name, t) : '',
        })}
        description={t('wallets.mergeDescription')}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={mergeLoading}
              onClick={() => {
                setMergeWallet(undefined);
                setMergeTargetId('');
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              loading={mergeLoading}
              disabled={!mergeTargetId}
              onClick={() => void confirmMerge()}
            >
              {t('wallets.mergeConfirm')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {mergeCandidates.length === 0 ? (
            <p className="text-sm text-content-muted">
              {t('wallets.mergeNoTarget', { currency: mergeWallet?.currency ?? '' })}
            </p>
          ) : (
            <Select
              id="wallet-merge-target"
              label={t('wallets.mergeTarget')}
              placeholder={t('wallets.mergeTargetPlaceholder')}
              value={mergeTargetId}
              onChange={(event) => setMergeTargetId(event.target.value)}
              options={mergeCandidates.map((wallet) => ({
                value: wallet.id,
                label: `${getDefaultLabel(wallet.name, t)} · ${wallet.currency}`,
              }))}
            />
          )}
          <p className="rounded-xl border border-warning-200 bg-warning-50/60 px-3 py-2.5 text-xs leading-relaxed text-warning-800 dark:border-warning-500/25 dark:bg-warning-500/10 dark:text-warning-200">
            {t('wallets.mergeWarning')}
          </p>
        </div>
      </ResponsiveDialog>

      {editorOpen && (
        <WalletEditor
          open
          {...(editingWallet ? { wallet: editingWallet } : {})}
          hasTransactions={editingWallet ? walletsWithTransactions.has(editingWallet.id) : false}
          onClose={() => {
            setCreating(false);
            setEditingWallet(undefined);
          }}
        />
      )}

      {transferWallet && (
        <TransactionEditor
          key={`transfer-${transferWallet.id}`}
          open
          initialType="transfer"
          initialWalletId={transferWallet.id}
          onClose={() => setTransferWallet(undefined)}
        />
      )}

      <ConfirmDialog
        open={archiveTarget !== undefined}
        onClose={() => {
          if (!archiveLoading) setArchiveTarget(undefined);
        }}
        onConfirm={() => void confirmWalletStatus()}
        title={t(archiveTarget?.isArchived ? 'wallets.restoreTitle' : 'wallets.archiveTitle', {
          name: archiveTarget ? getDefaultLabel(archiveTarget.name, t) : '',
        })}
        description={t(
          archiveTarget?.isArchived ? 'wallets.restoreDescription' : 'wallets.archiveDescription',
        )}
        confirmLabel={t(
          archiveTarget?.isArchived ? 'wallets.restoreConfirm' : 'wallets.archiveConfirm',
        )}
        tone={archiveTarget?.isArchived ? 'primary' : 'danger'}
        loading={archiveLoading}
      />
    </div>
  );
}
