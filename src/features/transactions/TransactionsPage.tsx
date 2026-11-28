import { forwardRef, useCallback, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  FilterX,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet as WalletIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { db } from '@/db';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Money } from '@/components/ui/Money';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useMoney } from '@/hooks/useMoney';
import { isEditableTransaction } from '@/lib/balances';
import { getCurrencyFractionDigits } from '@/lib/currency';
import { getLocalDateKey } from '@/lib/date-time';
import { getDefaultLabel } from '@/lib/defaults';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { deleteTransaction, restoreTransactions } from '@/lib/transaction-service';
import { useAuthStore } from '@/store/authStore';
import type { Category, EditableTransactionType, Transaction, Wallet } from '@/types';
import { cn } from '@/lib/utils';
import { TransactionEditor } from './TransactionEditor';

const filterSchema = z
  .object({
    search: z.string().max(120).optional(),
    type: z.enum(['all', 'income', 'expense', 'transfer']),
    walletId: z.string().optional(),
    categoryId: z.string().optional(),
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    amountMin: z.number().nonnegative().optional(),
    amountMax: z.number().nonnegative().optional(),
    tag: z.string().optional(),
    sort: z.enum(['dateDesc', 'dateAsc', 'amountDesc', 'amountAsc']),
  })
  .superRefine((values, context) => {
    if (values.dateFrom && values.dateTo && values.dateFrom > values.dateTo) {
      context.addIssue({
        code: 'custom',
        path: ['dateTo'],
        message: 'transactions.filters.dateOrder',
      });
    }
    if (
      values.amountMin != null &&
      values.amountMax != null &&
      values.amountMin > values.amountMax
    ) {
      context.addIssue({
        code: 'custom',
        path: ['amountMax'],
        message: 'transactions.filters.amountOrder',
      });
    }
  });

type FilterValues = z.infer<typeof filterSchema>;

const typeIcons = {
  income: ArrowDownLeft,
  expense: ArrowUpRight,
  transfer: ArrowLeftRight,
};

const typeTones = {
  income: 'bg-income-50 text-income-700 dark:bg-income-500/15 dark:text-income-300',
  expense: 'bg-expense-50 text-expense-700 dark:bg-expense-500/15 dark:text-expense-300',
  transfer: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
};

const TransactionRow = forwardRef<
  HTMLDivElement,
  {
    transaction: Transaction;
    category?: Category | undefined;
    wallet?: Wallet | undefined;
    destinationWallet?: Wallet | undefined;
    onEdit: () => void;
    onDelete: () => void;
  }
>(function TransactionRow(
  { transaction, category, wallet, destinationWallet, onEdit, onDelete },
  ref,
) {
  const { t } = useTranslation();
  const money = useMoney();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const reduceMotion = useReducedMotion();
  const [swiped, setSwiped] = useState(false);
  const rowType: EditableTransactionType = isEditableTransaction(transaction)
    ? transaction.type
    : 'expense';
  const Icon = typeIcons[rowType];
  const walletName = wallet ? getDefaultLabel(wallet.name, t) : t('transactions.unknownWallet');
  const categoryName = category
    ? getDefaultLabel(category.name, t)
    : t('transactions.uncategorized');
  const destinationName = destinationWallet
    ? getDefaultLabel(destinationWallet.name, t)
    : t('transactions.unknownWallet');

  return (
    <div ref={ref} className="relative overflow-hidden rounded-2xl">
      <div className="absolute inset-y-0 right-0 flex w-32 items-stretch">
        <button
          type="button"
          onClick={onEdit}
          className="flex flex-1 flex-col items-center justify-center gap-1 bg-brand-600 text-xs font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white md:hidden"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          {t('common.edit')}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="flex flex-1 flex-col items-center justify-center gap-1 bg-expense-600 text-xs font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white md:hidden"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('common.delete')}
        </button>
      </div>
      <motion.article
        layout={!reduceMotion}
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, x: swiped && !isDesktop ? -128 : 0 }}
        {...(reduceMotion ? {} : { exit: { opacity: 0, x: -24 } })}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        drag={isDesktop || reduceMotion ? false : 'x'}
        dragConstraints={{ left: -128, right: 0 }}
        dragElastic={0.08}
        dragMomentum={false}
        onDragEnd={(_, info) => setSwiped(info.offset.x < -55)}
        className="group relative flex min-w-0 items-center gap-3 border border-line bg-surface p-3 shadow-sm sm:gap-4 sm:p-4"
        style={{ touchAction: 'pan-y' }}
      >
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11',
            typeTones[rowType],
          )}
        >
          <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate text-sm font-semibold text-content">
              {transaction.type === 'transfer'
                ? `${walletName} → ${destinationName}`
                : categoryName}
            </p>
            {transaction.receiptId && (
              <ReceiptText
                className="h-4 w-4 shrink-0 text-content-subtle"
                aria-label={t('transactions.hasReceipt')}
              />
            )}
          </div>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-content-muted">
            <span>{walletName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {money.formatDate(transaction.occurredAt, { dateStyle: 'short', timeStyle: 'short' })}
            </span>
            {transaction.paymentMethod && transaction.type !== 'transfer' && (
              <Badge size="sm">
                {t(`transactions.paymentMethods.${transaction.paymentMethod}`)}
              </Badge>
            )}
          </div>
          {transaction.note && (
            <p className="mt-1 truncate text-xs text-content-muted">{transaction.note}</p>
          )}
          {transaction.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {transaction.tags.slice(0, 3).map((tag) => (
                <Badge key={tag} size="sm">
                  #{tag}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div className="shrink-0 text-right">
          <Money
            amountMinor={transaction.amountMinor}
            currency={transaction.currency}
            exchangeRate={transaction.exchangeRate}
            exchangeRateBase={transaction.exchangeRateBase}
            showPositiveSign={transaction.type === 'income'}
            animate={false}
            className={cn(
              'text-sm font-bold sm:text-base',
              transaction.type === 'income'
                ? 'text-income-700 dark:text-income-400'
                : transaction.type === 'expense'
                  ? 'text-expense-700 dark:text-expense-400'
                  : 'text-content',
            )}
          />
          {transaction.currency !== money.displayCurrency && (
            <p className="mt-1 text-[11px] text-content-subtle">
              {money.format(transaction.amountMinor, transaction.currency)}
            </p>
          )}
        </div>
        <div className="hidden shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 md:flex">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('transactions.editTransaction')}
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('transactions.deleteTransaction')}
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4 text-expense-500" aria-hidden="true" />
          </Button>
        </div>
      </motion.article>
    </div>
  );
});

export default function TransactionsPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{
    transactionId?: string | undefined;
    transferGroupId?: string | undefined;
    type: EditableTransactionType;
  } | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const {
    control,
    register,
    reset,
    formState: { errors },
  } = useForm<FilterValues>({
    resolver: zodResolver(filterSchema),
    defaultValues: {
      search: '',
      type: 'all',
      walletId: '',
      categoryId: '',
      dateFrom: '',
      dateTo: '',
      amountMin: undefined,
      amountMax: undefined,
      tag: '',
      sort: 'dateDesc',
    },
  });
  const filters = useWatch({ control });
  const data = useLiveQuery(async () => {
    if (!user) return undefined;
    const [wallets, categories, transactions] = await Promise.all([
      db.wallets
        .where('userId')
        .equals(user.id)
        .filter((wallet) => !wallet.deletedAt)
        .sortBy('sortOrder'),
      db.categories
        .where('userId')
        .equals(user.id)
        .filter((category) => !category.deletedAt)
        .sortBy('sortOrder'),
      db.transactions
        .where('userId')
        .equals(user.id)
        .filter((transaction) => !transaction.deletedAt)
        .sortBy('occurredAt'),
    ]);
    return { wallets, categories, transactions: transactions.reverse() };
  }, [user?.id]);

  const walletMap = useMemo(
    () => new Map((data?.wallets ?? []).map((wallet) => [wallet.id, wallet])),
    [data?.wallets],
  );
  const categoryMap = useMemo(
    () => new Map((data?.categories ?? []).map((category) => [category.id, category])),
    [data?.categories],
  );
  const displayAmount = useCallback(
    (transaction: Transaction) =>
      money.convert(transaction.amountMinor, transaction.currency, {
        exchangeRate: transaction.exchangeRate,
        historicalBaseCurrency: transaction.exchangeRateBase,
      }),
    [money],
  );
  const filtered = useMemo(() => {
    const query = (filters.search ?? '').trim().toLocaleLowerCase();
    const tag = (filters.tag ?? '').trim().toLocaleLowerCase();
    const factor = 10 ** getCurrencyFractionDigits(money.displayCurrency);
    const minimum = filters.amountMin == null ? null : Math.round(filters.amountMin * factor);
    const maximum = filters.amountMax == null ? null : Math.round(filters.amountMax * factor);
    const records = (data?.transactions ?? []).filter((transaction) => {
      if (transaction.type === 'debt_out' || transaction.type === 'debt_in') return false;
      if (transaction.transferLeg === 'destination') return false;
      if (filters.type !== 'all' && transaction.type !== filters.type) return false;
      if (filters.walletId && transaction.walletId !== filters.walletId) return false;
      if (filters.categoryId && transaction.categoryId !== filters.categoryId) return false;
      const date = getLocalDateKey(transaction.occurredAt);
      if (filters.dateFrom && date < filters.dateFrom) return false;
      if (filters.dateTo && date > filters.dateTo) return false;
      if (tag && !transaction.tags.some((item) => item.toLocaleLowerCase() === tag)) return false;
      const amount = displayAmount(transaction);
      if (minimum != null && (amount == null || amount < minimum)) return false;
      if (maximum != null && (amount == null || amount > maximum)) return false;
      if (query) {
        const wallet = walletMap.get(transaction.walletId);
        const category = transaction.categoryId
          ? categoryMap.get(transaction.categoryId)
          : undefined;
        const haystack = [
          transaction.note,
          transaction.tags.join(' '),
          wallet ? getDefaultLabel(wallet.name, t) : '',
          category ? getDefaultLabel(category.name, t) : '',
        ]
          .join(' ')
          .toLocaleLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
    return records.sort((left, right) => {
      if (filters.sort === 'dateAsc') return left.occurredAt.localeCompare(right.occurredAt);
      if (filters.sort === 'amountDesc')
        return (displayAmount(right) ?? 0) - (displayAmount(left) ?? 0);
      if (filters.sort === 'amountAsc')
        return (displayAmount(left) ?? 0) - (displayAmount(right) ?? 0);
      return right.occurredAt.localeCompare(left.occurredAt);
    });
  }, [
    data?.transactions,
    filters,
    displayAmount,
    money.displayCurrency,
    t,
    walletMap,
    categoryMap,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * 20, currentPage * 20);
  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const transaction of visible) {
      const date = getLocalDateKey(transaction.occurredAt);
      map.set(date, [...(map.get(date) ?? []), transaction]);
    }
    return [...map.entries()];
  }, [visible]);
  const totals = useMemo(
    () =>
      filtered.reduce(
        (result, transaction) => {
          const amount = displayAmount(transaction) ?? 0;
          if (transaction.type === 'income') result.income += amount;
          if (transaction.type === 'expense') result.expense += amount;
          return result;
        },
        { income: 0, expense: 0 },
      ),
    [filtered, displayAmount],
  );

  const confirmDelete = async () => {
    if (!user || !deleting) return;
    setDeleteLoading(true);
    try {
      const ids = await deleteTransaction(user.id, deleting.id);
      toast.success(t('transactions.deleted'), {
        action: {
          label: t('common.undo'),
          onClick: () => {
            void restoreTransactions(user.id, ids).catch(() =>
              toast.error(t(getFinanceErrorMessage(new Error()))),
            );
          },
        },
      });
      setDeleting(null);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setDeleteLoading(false);
    }
  };

  if (!user) return null;

  return (
    <div
      className={cn(
        'w-full min-w-0',
        embedded ? 'min-w-0' : 'mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10',
      )}
    >
      {embedded ? (
        <div className="mb-4 flex justify-end">
          <Button
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setEditor({ type: 'expense' })}
          >
            {t('transactions.add')}
          </Button>
        </div>
      ) : (
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
              {t('common.workspace')}
            </p>
            <h1 className="mt-2 text-title text-content">{t('navigation.transactions')}</h1>
            <p className="mt-2 text-sm text-content-muted">{t('transactions.description')}</p>
          </div>
          <Button
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setEditor({ type: 'expense' })}
          >
            {t('transactions.add')}
          </Button>
        </header>
      )}

      <StatGrid className="mb-6">
        <StatCard
          label={t('transactions.summary.income')}
          icon={TrendingUp}
          tone="income"
          value={
            <Money amountMinor={totals.income} currency={money.displayCurrency} convert={false} />
          }
          hint={t('transactions.summary.incomeHint')}
          info={t('transactions.summary.incomeInfo')}
        />
        <StatCard
          label={t('transactions.summary.expense')}
          icon={TrendingDown}
          tone="expense"
          value={
            <Money amountMinor={totals.expense} currency={money.displayCurrency} convert={false} />
          }
          hint={t('transactions.summary.expenseHint')}
          info={t('transactions.summary.expenseInfo')}
        />
        <StatCard
          label={t('transactions.summary.net')}
          icon={WalletIcon}
          tone="brand"
          value={
            <Money
              amountMinor={totals.income - totals.expense}
              currency={money.displayCurrency}
              convert={false}
            />
          }
          hint={t('transactions.summary.netHint')}
          info={t('transactions.summary.netInfo')}
        />
        <StatCard
          label={t('transactions.summary.count')}
          icon={ReceiptText}
          tone="neutral"
          value={money.formatNumber(filtered.length, 0)}
          hint={t('transactions.summary.countHint')}
          info={t('transactions.summary.countInfo')}
        />
      </StatGrid>

      <Card className="mb-6 p-4 sm:p-5">
        <form
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={(event) => event.preventDefault()}
          noValidate
        >
          <SearchInput
            label={t('transactions.search')}
            placeholder={t('transactions.searchPlaceholder')}
            containerClassName="sm:col-span-2 lg:col-span-1"
            value={filters.search ?? ''}
            {...register('search')}
          />
          <Select
            label={t('transactions.type')}
            options={[
              { value: 'all', label: t('transactions.filters.allTypes') },
              { value: 'income', label: t('transactions.types.income') },
              { value: 'expense', label: t('transactions.types.expense') },
              { value: 'transfer', label: t('transactions.types.transfer') },
            ]}
            {...register('type')}
          />
          <Select
            label={t('transactions.wallet')}
            options={[
              { value: '', label: t('transactions.filters.allWallets') },
              ...(data?.wallets ?? []).map((wallet) => ({
                value: wallet.id,
                label: getDefaultLabel(wallet.name, t),
              })),
            ]}
            {...register('walletId')}
          />
          <Select
            label={t('transactions.category')}
            options={[
              { value: '', label: t('transactions.filters.allCategories') },
              ...(data?.categories ?? []).map((category) => ({
                value: category.id,
                label: getDefaultLabel(category.name, t),
              })),
            ]}
            {...register('categoryId')}
          />
          <Input type="date" label={t('transactions.filters.dateFrom')} {...register('dateFrom')} />
          <Input
            type="date"
            label={t('transactions.filters.dateTo')}
            {...(errors.dateTo?.message ? { error: t(errors.dateTo.message) } : {})}
            {...register('dateTo')}
          />
          <Input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            label={t('transactions.filters.amountMin')}
            {...register('amountMin', {
              setValueAs: (value: string) => (value === '' ? undefined : Number(value)),
            })}
          />
          <Input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            label={t('transactions.filters.amountMax')}
            {...(errors.amountMax?.message ? { error: t(errors.amountMax.message) } : {})}
            {...register('amountMax', {
              setValueAs: (value: string) => (value === '' ? undefined : Number(value)),
            })}
          />
          <Input
            label={t('transactions.filters.tag')}
            placeholder={t('transactions.filters.tagPlaceholder')}
            {...register('tag')}
          />
          <Select
            label={t('transactions.sort')}
            options={[
              { value: 'dateDesc', label: t('transactions.sortOptions.dateDesc') },
              { value: 'dateAsc', label: t('transactions.sortOptions.dateAsc') },
              { value: 'amountDesc', label: t('transactions.sortOptions.amountDesc') },
              { value: 'amountAsc', label: t('transactions.sortOptions.amountAsc') },
            ]}
            {...register('sort')}
          />
          <Button
            variant="ghost"
            leftIcon={<FilterX className="h-4 w-4" aria-hidden="true" />}
            onClick={() => reset()}
            className="self-end"
          >
            {t('transactions.filters.clear')}
          </Button>
        </form>
      </Card>

      {data === undefined ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title={t('transactions.emptyTitle')}
          description={t('transactions.emptyDescription')}
          action={
            <Button
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setEditor({ type: 'expense' })}
            >
              {t('transactions.add')}
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {groups.map(([date, transactions]) => {
            const daily = filtered
              .filter((transaction) => getLocalDateKey(transaction.occurredAt) === date)
              .reduce(
                (result, transaction) => {
                  const amount = displayAmount(transaction) ?? 0;
                  if (transaction.type === 'income') result.income += amount;
                  if (transaction.type === 'expense') result.expense += amount;
                  return result;
                },
                { income: 0, expense: 0 },
              );
            return (
              <section key={date} aria-labelledby={`date-${date}`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                  <h2 id={`date-${date}`} className="text-sm font-semibold text-content">
                    {money.formatDate(`${date}T12:00:00`, { dateStyle: 'full' })}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-income-700 dark:text-income-400">
                      +{' '}
                      <Money
                        amountMinor={daily.income}
                        currency={money.displayCurrency}
                        convert={false}
                        animate={false}
                      />
                    </span>
                    <span className="text-expense-700 dark:text-expense-400">
                      −{' '}
                      <Money
                        amountMinor={daily.expense}
                        currency={money.displayCurrency}
                        convert={false}
                        animate={false}
                      />
                    </span>
                  </div>
                </div>
                <div className="group space-y-2">
                  <AnimatePresence initial={false} mode="popLayout">
                    {transactions.map((transaction) => (
                      <TransactionRow
                        key={transaction.id}
                        transaction={transaction}
                        category={
                          transaction.categoryId
                            ? categoryMap.get(transaction.categoryId)
                            : undefined
                        }
                        wallet={walletMap.get(transaction.walletId)}
                        destinationWallet={
                          transaction.destinationWalletId
                            ? walletMap.get(transaction.destinationWalletId)
                            : undefined
                        }
                        onEdit={() => {
                          if (!isEditableTransaction(transaction)) return;
                          setEditor({
                            transactionId:
                              transaction.type === 'transfer' ? undefined : transaction.id,
                            transferGroupId: transaction.transferGroupId,
                            type: transaction.type,
                          });
                        }}
                        onDelete={() => setDeleting(transaction)}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              </section>
            );
          })}
          <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} />
        </div>
      )}

      <TransactionEditor
        open={editor !== null}
        onClose={() => setEditor(null)}
        initialType={editor?.type ?? 'expense'}
        transactionId={editor?.transactionId}
        transferGroupId={editor?.transferGroupId}
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
        title={t('transactions.deleteTitle')}
        description={t('transactions.deleteDescription')}
        confirmLabel={t('common.delete')}
        loading={deleteLoading}
      />
    </div>
  );
}
