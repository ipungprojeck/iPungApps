import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { motion, useReducedMotion } from 'framer-motion';
import { ImagePlus, ReceiptText, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { db } from '@/db';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Dialog } from '@/components/ui/Dialog';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useMoney } from '@/hooks/useMoney';
import { isCashflowTransaction, isEditableTransaction } from '@/lib/balances';
import {
  currencyDefinitions,
  getCurrencyFractionDigits,
  isSupportedCurrency,
  type SupportedCurrency,
} from '@/lib/currency';
import { getDefaultLabel } from '@/lib/defaults';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { saveReceipt } from '@/lib/receipt-service';
import {
  createIncomeExpense,
  createTransfer,
  updateIncomeExpense,
  updateTransfer,
  type IncomeExpenseInput,
  type TransferInput,
} from '@/lib/transaction-service';
import { useAuthStore } from '@/store/authStore';
import type { Category, EditableTransactionType, Transaction, Wallet } from '@/types';
import { cn } from '@/lib/utils';

const currencySchema = z.enum(
  currencyDefinitions.map(({ code }) => code) as [SupportedCurrency, ...SupportedCurrency[]],
);

function resolveCurrency(value: string | undefined, fallback: string): SupportedCurrency {
  if (value && isSupportedCurrency(value)) return value;
  return isSupportedCurrency(fallback) ? fallback : 'IDR';
}

const transactionSchema = z
  .object({
    type: z.enum(['income', 'expense', 'transfer']),
    amount: z
      .number('transactions.validation.amountRequired')
      .positive('transactions.validation.amountPositive'),
    currency: currencySchema,
    occurredAt: z
      .string()
      .min(1, 'transactions.validation.dateRequired')
      .refine(
        (value) => !Number.isNaN(new Date(value).getTime()),
        'transactions.validation.dateInvalid',
      ),
    walletId: z.string().min(1, 'transactions.validation.walletRequired'),
    categoryId: z.string().optional(),
    destinationWalletId: z.string().optional(),
    paymentMethod: z.enum(['cash', 'bank_transfer', 'card', 'e_wallet', 'other']).optional(),
    note: z.string().max(500, 'transactions.validation.noteTooLong').optional(),
    tags: z.string().max(240, 'transactions.validation.tagsTooLong').optional(),
    receiptId: z.string().optional(),
  })
  .superRefine((values, context) => {
    if (values.type !== 'transfer' && !values.categoryId) {
      context.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: 'transactions.validation.categoryRequired',
      });
    }
    if (values.type === 'transfer') {
      if (!values.destinationWalletId) {
        context.addIssue({
          code: 'custom',
          path: ['destinationWalletId'],
          message: 'transactions.validation.destinationRequired',
        });
      } else if (values.destinationWalletId === values.walletId) {
        context.addIssue({
          code: 'custom',
          path: ['destinationWalletId'],
          message: 'transactions.validation.destinationDifferent',
        });
      }
    }
    const digits = getCurrencyFractionDigits(values.currency);
    if (Math.round(values.amount * 10 ** digits) <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'transactions.validation.amountTooSmall',
      });
    }
  });

type TransactionValues = z.infer<typeof transactionSchema>;

export interface TransactionEditorProps {
  open: boolean;
  onClose: () => void;
  initialType?: EditableTransactionType | undefined;
  initialWalletId?: string | undefined;
  transactionId?: string | undefined;
  transferGroupId?: string | undefined;
  onSaved?: (() => void) | undefined;
}

interface EditorData {
  wallets: Wallet[];
  categories: Category[];
  existing?: Transaction | undefined;
  latest: Transaction[];
}

function localDateTimeValue(value?: string): string {
  return value
    ? format(new Date(value), "yyyy-MM-dd'T'HH:mm")
    : format(new Date(), "yyyy-MM-dd'T'HH:mm");
}

function parseTags(value: string | undefined): string[] {
  return Array.from(
    new Set(
      (value ?? '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ).slice(0, 20);
}

function ReceiptPreview({
  receiptId,
  onRemove,
  disabled,
}: {
  receiptId?: string | undefined;
  onRemove: () => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const receipt = useLiveQuery(
    async () => (receiptId && user ? db.receipts.get(receiptId) : undefined),
    [receiptId, user?.id],
  );
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!receipt || !imageRef.current) return;
    const objectUrl = URL.createObjectURL(receipt.blob);
    imageRef.current.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [receipt]);

  if (!receiptId) return null;
  if (!receipt) return <Skeleton className="h-20 w-full rounded-2xl" />;

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-muted/60 p-3">
      <img
        ref={imageRef}
        alt={t('transactions.receiptPreview')}
        className="h-16 w-16 shrink-0 rounded-xl bg-surface object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-content">{receipt.name}</p>
        <p className="mt-1 text-xs text-content-muted">
          {t('transactions.receiptStoredLocally', {
            size: t('common.kilobytes', {
              value: Math.max(1, Math.round(receipt.size / 1024)),
            }),
          })}
        </p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('transactions.removeReceipt')}
        disabled={disabled}
        onClick={onRemove}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

function TransactionForm({
  data,
  initialType,
  initialWalletId,
  existing,
  transferGroupId,
  onClose,
  onSaved,
  onTypeChange,
}: {
  data: EditorData;
  initialType: EditableTransactionType;
  initialWalletId?: string | undefined;
  existing?: Transaction | undefined;
  transferGroupId?: string | undefined;
  onClose: () => void;
  onSaved?: (() => void) | undefined;
  onTypeChange: (type: EditableTransactionType) => void;
}) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const reduceMotion = useReducedMotion();
  const [uploading, setUploading] = useState(false);
  const activeWallets = data.wallets.filter((wallet) => !wallet.isArchived && !wallet.deletedAt);
  const existingType: EditableTransactionType =
    existing && isEditableTransaction(existing) ? existing.type : initialType;
  const initialWallet =
    activeWallets.find((wallet) => wallet.id === (existing?.walletId ?? initialWalletId)) ??
    activeWallets[0];
  const initialCategory =
    (data.categories.find((category) => category.id === existing?.categoryId) ??
    data.latest.find((transaction) => transaction.type === initialType && transaction.categoryId)
      ?.categoryId)
      ? data.categories.find(
          (category) =>
            category.id ===
            data.latest.find(
              (transaction) => transaction.type === initialType && transaction.categoryId,
            )?.categoryId,
        )
      : data.categories.find(
          (category) => category.kind === initialType && !category.parentId && !category.deletedAt,
        );
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<TransactionValues>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      type: existingType,
      amount: existing
        ? existing.amountMinor / 10 ** getCurrencyFractionDigits(existing.currency)
        : 0,
      currency: resolveCurrency(existing?.currency, initialWallet?.currency ?? money.baseCurrency),
      occurredAt: localDateTimeValue(existing?.occurredAt),
      walletId: existing?.walletId ?? initialWallet?.id ?? '',
      ...(existing?.categoryId || (initialType !== 'transfer' && initialCategory?.id)
        ? { categoryId: existing?.categoryId ?? initialCategory?.id ?? '' }
        : {}),
      ...(existing?.destinationWalletId ||
      (initialType === 'transfer' &&
        activeWallets.find((wallet) => wallet.id !== initialWallet?.id)?.id)
        ? {
            destinationWalletId:
              existing?.destinationWalletId ??
              activeWallets.find((wallet) => wallet.id !== initialWallet?.id)?.id ??
              '',
          }
        : {}),
      paymentMethod: existing?.paymentMethod ?? 'cash',
      note: existing?.note ?? '',
      tags: existing?.tags.join(', ') ?? '',
      ...(existing?.receiptId ? { receiptId: existing.receiptId } : {}),
    },
  });
  const type = useWatch({ control, name: 'type' });
  const currency = useWatch({ control, name: 'currency' });
  const walletId = useWatch({ control, name: 'walletId' });
  const receiptId = useWatch({ control, name: 'receiptId' });
  const destinationWalletId = useWatch({ control, name: 'destinationWalletId' });
  const categories = data.categories.filter(
    (category) => !category.deletedAt && (type === 'transfer' || category.kind === type),
  );
  const categoryLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const category of data.categories) {
      const parent = category.parentId
        ? data.categories.find((item) => item.id === category.parentId)
        : undefined;
      labels.set(
        category.id,
        parent
          ? `${getDefaultLabel(parent.name, t)} / ${getDefaultLabel(category.name, t)}`
          : getDefaultLabel(category.name, t),
      );
    }
    return labels;
  }, [data.categories, t]);
  const selectableWallets = data.wallets.filter(
    (wallet) => !wallet.deletedAt && (!wallet.isArchived || wallet.id === existing?.walletId),
  );
  const showWalletPicker = selectableWallets.length > 1;
  const walletOptions = selectableWallets.map((wallet) => ({
    value: wallet.id,
    label: `${getDefaultLabel(wallet.name, t)} · ${wallet.currency}${wallet.isArchived ? ` (${t('wallets.archived')})` : ''}`,
  }));
  const destinationOptions = activeWallets
    .filter((wallet) => wallet.id !== walletId)
    .map((wallet) => ({ value: wallet.id, label: getDefaultLabel(wallet.name, t) }));
  const categoryOptions = categories.map((category) => ({
    value: category.id,
    label: categoryLabels.get(category.id) ?? category.name,
  }));

  const changeType = (nextType: EditableTransactionType) => {
    onTypeChange(nextType);
    setValue('type', nextType, { shouldValidate: true });
    setValue('receiptId', undefined);
    if (nextType === 'transfer') {
      setValue('categoryId', undefined);
      setValue('destinationWalletId', activeWallets.find((wallet) => wallet.id !== walletId)?.id);
      return;
    }
    const latestCategory = data.latest.find(
      (transaction) => transaction.type === nextType && transaction.categoryId,
    )?.categoryId;
    const fallback = data.categories.find(
      (category) => category.kind === nextType && !category.parentId && !category.deletedAt,
    );
    setValue('categoryId', latestCategory ?? fallback?.id);
  };

  const submit: SubmitHandler<TransactionValues> = async (values) => {
    if (!user) return;
    const amountMinor = Math.round(
      values.amount * 10 ** getCurrencyFractionDigits(values.currency),
    );
    const tags = parseTags(values.tags);
    const occurredAt = new Date(values.occurredAt).toISOString();
    const context = { baseCurrency: money.baseCurrency, rates: money.rates };
    try {
      if (values.type === 'transfer') {
        const input: TransferInput = {
          amountMinor,
          currency: values.currency,
          sourceWalletId: values.walletId,
          destinationWalletId: values.destinationWalletId ?? '',
          occurredAt,
          note: values.note,
          tags,
        };
        if (transferGroupId) await updateTransfer(user.id, transferGroupId, input, context);
        else await createTransfer(user.id, input, context);
      } else {
        const input: IncomeExpenseInput = {
          type: values.type,
          amountMinor,
          currency: values.currency,
          walletId: values.walletId,
          categoryId: values.categoryId ?? '',
          occurredAt,
          note: values.note,
          tags,
          paymentMethod: values.paymentMethod,
          receiptId: values.receiptId,
        };
        if (existing) await updateIncomeExpense(user.id, existing.id, input, context);
        else await createIncomeExpense(user.id, input, context);
      }
      toast.success(t(existing ? 'transactions.updated' : 'transactions.created'));
      onSaved?.();
      onClose();
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    }
  };

  const uploadReceipt = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploading(true);
    try {
      const receipt = await saveReceipt(user.id, file);
      setValue('receiptId', receipt.id, { shouldValidate: true });
      toast.success(t('transactions.receiptSaved'));
    } catch {
      toast.error(t('transactions.receiptFailed'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <form id="transaction-form" className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
      <div
        className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface-muted p-1"
        role="group"
        aria-label={t('transactions.type')}
      >
        {(['expense', 'income', 'transfer'] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={type === item}
            onClick={() => changeType(item)}
            className={cn(
              'relative min-h-10 rounded-xl px-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
              type === item ? 'text-content' : 'text-content-muted hover:text-content',
            )}
          >
            {type === item && (
              <motion.span
                layoutId="transaction-type-active"
                className="absolute inset-0 -z-0 rounded-xl bg-surface shadow-sm ring-1 ring-line"
                transition={
                  reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 450, damping: 32 }
                }
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">{t(`transactions.types.${item}`)}</span>
          </button>
        ))}
      </div>

      <Controller
        control={control}
        name="amount"
        render={({ field }) => (
          <CurrencyInput
            id="transaction-amount"
            label={t('transactions.amount')}
            currency={currency}
            value={field.value}
            onValueChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
            autoComplete="off"
            {...(errors.amount?.message ? { error: t(errors.amount.message) } : {})}
            className="h-14 text-lg"
          />
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          id="transaction-currency"
          label={t('transactions.currency')}
          options={currencyDefinitions.map(({ code }) => ({ value: code, label: code }))}
          {...(errors.currency?.message ? { error: t(errors.currency.message) } : {})}
          {...register('currency')}
        />
        <Input
          id="transaction-occurred-at"
          type="datetime-local"
          label={t('transactions.dateTime')}
          {...(errors.occurredAt?.message ? { error: t(errors.occurredAt.message) } : {})}
          {...register('occurredAt')}
        />
        {showWalletPicker ? (
          <Select
            id="transaction-wallet"
            label={t(type === 'transfer' ? 'transactions.sourceWallet' : 'transactions.wallet')}
            options={walletOptions}
            placeholder={t('transactions.selectWallet')}
            {...(errors.walletId?.message ? { error: t(errors.walletId.message) } : {})}
            {...register('walletId')}
            onChange={(event) => {
              register('walletId').onChange(event);
              const wallet = activeWallets.find((item) => item.id === event.target.value);
              if (wallet)
                setValue('currency', resolveCurrency(wallet.currency, money.baseCurrency));
              if (destinationWalletId === event.target.value) {
                setValue(
                  'destinationWalletId',
                  activeWallets.find((item) => item.id !== event.target.value)?.id,
                );
              }
            }}
          />
        ) : (
          <div className="min-w-0">
            <p className="mb-1.5 text-xs font-semibold text-content-muted">
              {t(type === 'transfer' ? 'transactions.sourceWallet' : 'transactions.wallet')}
            </p>
            <p className="flex min-h-11 items-center rounded-control border border-line bg-surface-muted px-3 text-sm font-medium text-content">
              <span className="min-w-0 truncate">{walletOptions[0]?.label ?? '—'}</span>
            </p>
          </div>
        )}
        {type === 'transfer' ? (
          <Select
            id="transaction-destination-wallet"
            label={t('transactions.destinationWallet')}
            options={destinationOptions}
            placeholder={t('transactions.selectDestination')}
            {...(errors.destinationWalletId?.message
              ? { error: t(errors.destinationWalletId.message) }
              : {})}
            {...register('destinationWalletId')}
          />
        ) : (
          <Select
            id="transaction-category"
            label={t('transactions.category')}
            options={categoryOptions}
            placeholder={t('transactions.selectCategory')}
            {...(errors.categoryId?.message ? { error: t(errors.categoryId.message) } : {})}
            {...register('categoryId')}
          />
        )}
        {type !== 'transfer' && (
          <Select
            id="transaction-payment-method"
            label={t('transactions.paymentMethod')}
            options={[
              { value: 'cash', label: t('transactions.paymentMethods.cash') },
              { value: 'bank_transfer', label: t('transactions.paymentMethods.bank_transfer') },
              { value: 'card', label: t('transactions.paymentMethods.card') },
              { value: 'e_wallet', label: t('transactions.paymentMethods.e_wallet') },
              { value: 'other', label: t('transactions.paymentMethods.other') },
            ]}
            {...register('paymentMethod')}
          />
        )}
      </div>

      <Input
        id="transaction-tags"
        label={t('transactions.tags')}
        hint={t('transactions.tagsHint')}
        placeholder={t('transactions.tagsPlaceholder')}
        {...(errors.tags?.message ? { error: t(errors.tags.message) } : {})}
        {...register('tags')}
      />
      <Textarea
        id="transaction-note"
        label={t('transactions.note')}
        placeholder={t('transactions.notePlaceholder')}
        {...(errors.note?.message ? { error: t(errors.note.message) } : {})}
        {...register('note')}
      />

      {type !== 'transfer' && (
        <Field label={t('transactions.receipt')} hint={t('transactions.receiptHint')}>
          {({ controlId, describedBy }) => (
            <div className="space-y-3">
              <ReceiptPreview
                receiptId={receiptId}
                onRemove={() => setValue('receiptId', undefined)}
                disabled={uploading}
              />
              <label
                htmlFor={controlId}
                className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-surface-muted/40 px-4 text-sm font-semibold text-content-muted transition-colors hover:border-brand-400 hover:text-brand-600 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-500"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                {uploading ? t('transactions.compressingReceipt') : t('transactions.uploadReceipt')}
              </label>
              <input
                id={controlId}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-describedby={describedBy}
                disabled={uploading}
                onChange={(event) => void uploadReceipt(event.target.files?.[0])}
              />
            </div>
          )}
        </Field>
      )}
    </form>
  );
}

export function TransactionEditor({
  open,
  onClose,
  initialType = 'expense',
  initialWalletId,
  transactionId,
  transferGroupId,
  onSaved,
}: TransactionEditorProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [selectedType, setSelectedType] = useState<EditableTransactionType>();
  const data = useLiveQuery<EditorData | undefined>(async () => {
    if (!open || !user) return undefined;
    const [wallets, categories, latest] = await Promise.all([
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
        .filter((transaction) => !transaction.deletedAt && isCashflowTransaction(transaction))
        .sortBy('occurredAt'),
    ]);
    let existing: Transaction | undefined;
    if (transactionId) existing = await db.transactions.get(transactionId);
    else if (transferGroupId) {
      const transfers = await db.transactions
        .where('transferGroupId')
        .equals(transferGroupId)
        .filter((transaction) => transaction.userId === user.id && !transaction.deletedAt)
        .toArray();
      existing =
        transfers.find((transaction) => transaction.transferLeg !== 'destination') ?? transfers[0];
    }
    return {
      wallets,
      categories,
      latest: latest.reverse(),
      ...(existing ? { existing } : {}),
    };
  }, [open, user?.id, transactionId, transferGroupId]);

  const type: EditableTransactionType =
    data?.existing && isEditableTransaction(data.existing)
      ? data.existing.type
      : (selectedType ?? initialType);
  const title = t(
    data?.existing
      ? 'transactions.editTitle'
      : type === 'transfer'
        ? 'transactions.newTransfer'
        : `transactions.new${type === 'income' ? 'Income' : 'Expense'}`,
  );
  const content =
    data === undefined ? (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    ) : data.wallets.length === 0 ? (
      <EmptyState
        icon={ReceiptText}
        title={t('transactions.noWalletTitle')}
        description={t('transactions.noWalletDescription')}
      />
    ) : (
      <TransactionForm
        data={data}
        key={data.existing?.id ?? `new-${initialType}`}
        initialType={initialType}
        {...(initialWalletId ? { initialWalletId } : {})}
        {...(data.existing ? { existing: data.existing } : {})}
        {...((data.existing?.transferGroupId ?? transferGroupId)
          ? { transferGroupId: data.existing?.transferGroupId ?? transferGroupId }
          : {})}
        onClose={onClose}
        onTypeChange={setSelectedType}
        {...(onSaved ? { onSaved } : {})}
      />
    );
  const footer =
    data && data.wallets.length > 0 ? (
      <>
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" form="transaction-form">
          {t(data.existing ? 'common.save' : 'common.add')}
        </Button>
      </>
    ) : undefined;

  if (isDesktop) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        title={title}
        description={t('transactions.editorDescription')}
        size="lg"
        footer={footer}
      >
        {content}
      </Dialog>
    );
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      side="bottom"
      title={title}
      description={t('transactions.editorDescription')}
      footer={footer}
    >
      {content}
    </Drawer>
  );
}
