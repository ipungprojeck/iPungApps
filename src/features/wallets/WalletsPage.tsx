import { useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { Archive, Pencil, Plus, RotateCcw, WalletCards } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { db } from '@/db';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import { calculateWalletBalances } from '@/lib/balances';
import { getDefaultLabel } from '@/lib/defaults';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { reorderWallet, setWalletArchived } from '@/lib/wallet-service';
import { useAuthStore } from '@/store/authStore';
import type { Transaction, Wallet } from '@/types';
import { FinanceIcon, FinanceOrderControls } from '@/features/finance-shared/FinanceVisuals';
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
      const converted = convert(balances.get(wallet.id) ?? 0, wallet.currency);
      if (converted == null) return null;
      total += converted;
    }
    return total;
  }, [balances, convert, walletList]);
  const activeCount = walletList.filter((wallet) => !wallet.isArchived).length;
  const archivedCount = walletList.length - activeCount;
  const editorOpen = creating || editingWallet !== undefined;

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

  if (!user) return null;

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <header className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-title text-content">{t('navigation.wallets')}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
            {t('wallets.description')}
          </p>
          <p className="mt-3 text-xs font-medium text-content-muted">
            {t('wallets.activeCount', { count: activeCount })} ·{' '}
            {t('wallets.archivedCount', { count: archivedCount })}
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

      <Card className="mb-6 min-w-0 overflow-hidden border-transparent bg-primary-gradient text-white shadow-soft sm:mb-8">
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
            {t('wallets.totalBalanceDescription', { currency: displayCurrency })}
          </p>
        </div>
      </Card>

      {wallets === undefined ? (
        <div
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          role="status"
          aria-label={t('common.loading')}
        >
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-56 rounded-2xl" />
          ))}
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
        <MotionConfig reducedMotion="user">
          <motion.ul
            layout
            aria-label={t('wallets.listLabel')}
            className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3"
          >
            <AnimatePresence initial={false} mode="popLayout">
              {walletList.map((wallet, index) => {
                const label = getDefaultLabel(wallet.name, t);
                const walletBusy = moving?.id === wallet.id;
                return (
                  <motion.li
                    key={wallet.id}
                    layout
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    {...(!reduceMotion ? { exit: { opacity: 0, scale: 0.97 } } : {})}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="min-w-0"
                  >
                    <Card
                      variant={wallet.isArchived ? 'muted' : 'default'}
                      className="flex h-full min-w-0 flex-col p-4 sm:p-5"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <FinanceIcon name={wallet.icon} color={wallet.color} />
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <h2 className="min-w-0 max-w-full break-words text-base font-semibold tracking-tight text-content">
                              {label}
                            </h2>
                            {wallet.isArchived && (
                              <Badge variant="neutral" size="sm">
                                {t('wallets.archived')}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 break-words text-xs text-content-muted">
                            {t(`wallets.types.${wallet.type}`)} · {wallet.currency}
                          </p>
                        </div>
                      </div>

                      <div className="mt-5 min-w-0 rounded-2xl bg-surface-muted/60 p-3">
                        <p className="text-xs font-medium text-content-muted">
                          {t('wallets.balance')}
                        </p>
                        <Money
                          amountMinor={balances.get(wallet.id) ?? 0}
                          currency={wallet.currency}
                          convert={false}
                          className="mt-1 max-w-full break-words text-xl font-bold tracking-tight text-content"
                        />
                      </div>

                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
                        <FinanceOrderControls
                          canMoveUp={index > 0}
                          canMoveDown={index < walletList.length - 1}
                          onMove={(direction) => void moveWallet(wallet, direction)}
                          upLabel={t('wallets.moveUp', { name: label })}
                          downLabel={t('wallets.moveDown', { name: label })}
                          disabled={archiveLoading || moving !== undefined}
                          movingDirection={walletBusy ? moving.direction : undefined}
                        />
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t('wallets.edit', { name: label })}
                            title={t('wallets.edit', { name: label })}
                            disabled={archiveLoading || moving !== undefined}
                            onClick={() => setEditingWallet(wallet)}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t(
                              wallet.isArchived ? 'wallets.restore' : 'wallets.archive',
                              {
                                name: label,
                              },
                            )}
                            title={t(wallet.isArchived ? 'wallets.restore' : 'wallets.archive', {
                              name: label,
                            })}
                            loading={archiveLoading && archiveTarget?.id === wallet.id}
                            disabled={archiveLoading || moving !== undefined}
                            onClick={() => setArchiveTarget(wallet)}
                          >
                            {!(archiveLoading && archiveTarget?.id === wallet.id) &&
                              (wallet.isArchived ? (
                                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Archive className="h-4 w-4" aria-hidden="true" />
                              ))}
                          </Button>
                        </div>
                      </div>
                    </Card>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </motion.ul>
        </MotionConfig>
      )}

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
