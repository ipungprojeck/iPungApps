import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useMoney } from '@/hooks/useMoney';
import { isSupportedCurrency } from '@/lib/currency';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { createRecurring, updateRecurring, type RecurringInput } from '@/lib/recurring-service';
import { useAuthStore } from '@/store/authStore';
import type {
  Category,
  EditableTransactionType,
  RecurrenceFrequency,
  RecurringTransaction,
  Wallet,
} from '@/types';
import { cn } from '@/lib/utils';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  categoryLabel,
  definedProperties,
  isValidDateKey,
  majorToMinor,
  minorToMajor,
  supportedCurrencyOptions,
  todayDate,
  walletLabel,
} from '@/features/planning-shared/planning-utils';

const recurringSchema = z
  .object({
    type: z.enum(['income', 'expense', 'transfer'], 'recurring.validation.typeInvalid'),
    amount: z
      .number('recurring.validation.amountRequired')
      .positive('recurring.validation.amountPositive'),
    currency: z
      .string()
      .refine(
        (value): boolean => isSupportedCurrency(value),
        'recurring.validation.currencyRequired',
      ),
    walletId: z.string().min(1, 'recurring.validation.walletRequired'),
    categoryId: z.string().optional(),
    destinationWalletId: z.string().optional(),
    frequency: z.enum(
      ['daily', 'weekly', 'monthly', 'yearly'],
      'recurring.validation.frequencyInvalid',
    ),
    interval: z
      .number('recurring.validation.intervalRequired')
      .int('recurring.validation.intervalInvalid')
      .min(1, 'recurring.validation.intervalMin')
      .max(99, 'recurring.validation.intervalMax'),
    startDate: z.string().refine(isValidDateKey, 'recurring.validation.startDateInvalid'),
    endDate: z
      .string()
      .refine(
        (value) => value === '' || isValidDateKey(value),
        'recurring.validation.endDateInvalid',
      )
      .optional(),
    autoPost: z.boolean(),
    note: z.string().max(500, 'recurring.validation.noteTooLong').optional(),
  })
  .superRefine((values, context) => {
    if (values.type !== 'transfer' && !values.categoryId) {
      context.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: 'recurring.validation.categoryRequired',
      });
    }
    if (values.type === 'transfer') {
      if (!values.destinationWalletId) {
        context.addIssue({
          code: 'custom',
          path: ['destinationWalletId'],
          message: 'recurring.validation.destinationRequired',
        });
      } else if (values.destinationWalletId === values.walletId) {
        context.addIssue({
          code: 'custom',
          path: ['destinationWalletId'],
          message: 'recurring.validation.destinationDifferent',
        });
      }
    }
    if (values.endDate && values.endDate < values.startDate) {
      context.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'recurring.validation.endDateBeforeStart',
      });
    }
    const amountMinor = majorToMinor(values.amount, values.currency);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'recurring.validation.amountTooSmall',
      });
    }
  });

type RecurringValues = z.infer<typeof recurringSchema>;

interface RecurringFormProps {
  open: boolean;
  wallets: readonly Wallet[];
  categories: readonly Category[];
  existing?: RecurringTransaction;
  onClose: () => void;
  onSaved?: () => void;
}

export function RecurringForm({
  open,
  wallets,
  categories,
  existing,
  onClose,
  onSaved,
}: RecurringFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const reduceMotion = useReducedMotion();
  const [serverError, setServerError] = useState<string>();
  const activeWallets = wallets.filter((wallet) => !wallet.deletedAt && !wallet.isArchived);
  const initialWallet =
    activeWallets.find((wallet) => wallet.id === existing?.walletId) ?? activeWallets[0];
  const initialType: EditableTransactionType =
    existing?.type === 'income' || existing?.type === 'expense' || existing?.type === 'transfer'
      ? existing.type
      : 'expense';
  const initialCategory =
    categories.find(
      (category) =>
        category.id === existing?.categoryId &&
        !category.deletedAt &&
        category.kind === initialType,
    ) ??
    categories.find(
      (category) => category.kind === initialType && !category.parentId && !category.deletedAt,
    );
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RecurringValues>({
    resolver: zodResolver(recurringSchema),
    defaultValues: {
      type: initialType,
      ...(existing ? { amount: minorToMajor(existing.amountMinor, existing.currency) } : {}),
      currency: existing?.currency ?? initialWallet?.currency ?? money.baseCurrency,
      walletId: existing?.walletId ?? initialWallet?.id ?? '',
      categoryId:
        existing?.categoryId ?? (initialType === 'transfer' ? undefined : initialCategory?.id),
      destinationWalletId:
        existing?.destinationWalletId ??
        (initialType === 'transfer'
          ? activeWallets.find((wallet) => wallet.id !== initialWallet?.id)?.id
          : undefined),
      frequency: existing?.frequency ?? 'monthly',
      interval: existing?.interval ?? 1,
      startDate: existing?.startDate ?? todayDate(),
      endDate: existing?.endDate ?? '',
      autoPost: existing?.autoPost ?? true,
      note: existing?.note ?? '',
    },
  });
  const type = useWatch({ control, name: 'type' }) ?? 'expense';
  const currency = useWatch({ control, name: 'currency' }) ?? money.baseCurrency;
  const walletId = useWatch({ control, name: 'walletId' }) ?? '';
  const destinationWalletId = useWatch({ control, name: 'destinationWalletId' });
  const startDate = useWatch({ control, name: 'startDate' }) ?? '';
  const autoPost = useWatch({ control, name: 'autoPost' }) ?? true;
  const walletOptions = activeWallets.map((wallet) => ({
    value: wallet.id,
    label: `${walletLabel(wallet, t)} · ${wallet.currency}`,
  }));
  const categoryOptions = categories
    .filter((category) => !category.deletedAt && category.kind === type)
    .map((category) => ({
      value: category.id,
      label: categoryLabel(category, categories, t),
    }));
  const destinationOptions = activeWallets
    .filter((wallet) => wallet.id !== walletId)
    .map((wallet) => ({ value: wallet.id, label: walletLabel(wallet, t) }));

  const changeType = (nextType: EditableTransactionType) => {
    setValue('type', nextType, { shouldValidate: true });
    if (nextType === 'transfer') {
      setValue('categoryId', undefined);
      setValue('destinationWalletId', activeWallets.find((wallet) => wallet.id !== walletId)?.id);
      return;
    }
    setValue('destinationWalletId', undefined);
    setValue(
      'categoryId',
      categories.find(
        (category) => category.kind === nextType && !category.parentId && !category.deletedAt,
      )?.id,
    );
  };

  const submit: SubmitHandler<RecurringValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    const input: RecurringInput = {
      walletId: values.walletId,
      type: values.type,
      amountMinor: majorToMinor(values.amount, values.currency),
      currency: values.currency,
      frequency: values.frequency,
      interval: values.interval,
      startDate: values.startDate,
      autoPost: values.autoPost,
      categoryId: values.type === 'transfer' ? '' : (values.categoryId ?? ''),
      destinationWalletId: values.type === 'transfer' ? (values.destinationWalletId ?? '') : '',
      endDate: values.endDate ?? '',
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
    };
    try {
      if (existing) await updateRecurring(user.id, existing.id, input);
      else await createRecurring(user.id, input);
      toast.success(t(existing ? 'recurring.updated' : 'recurring.created'));
      onSaved?.();
      onClose();
    } catch (error) {
      const messageKey = getFinanceErrorMessage(error);
      setServerError(messageKey);
      toast.error(t(messageKey));
    }
  };

  const title = t(existing ? 'recurring.editTitle' : 'recurring.createTitle');
  const description = t('recurring.editorDescription');

  if (activeWallets.length === 0) {
    return (
      <PlanningEditor
        open={open}
        onClose={onClose}
        title={title}
        description={description}
        size="md"
      >
        <EmptyState
          title={t('recurring.noWalletTitle')}
          description={t('recurring.noWalletDescription')}
        />
      </PlanningEditor>
    );
  }

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="recurring-form" loading={isSubmitting}>
            {t('recurring.save')}
          </Button>
        </>
      }
    >
      <form id="recurring-form" className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
        {serverError && (
          <p
            role="alert"
            className="rounded-2xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {t(serverError)}
          </p>
        )}
        <div
          className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface-muted p-1"
          role="group"
          aria-label={t('recurring.type')}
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
                  layoutId="recurring-type-active"
                  className="absolute inset-0 rounded-xl bg-surface shadow-sm ring-1 ring-line"
                  transition={
                    reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 450, damping: 32 }
                  }
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{t(`recurring.types.${item}`)}</span>
            </button>
          ))}
        </div>

        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <CurrencyInput
              id="recurring-amount"
              label={t('recurring.amount')}
              currency={currency}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              ref={field.ref}
              {...definedProperties({
                error: errors.amount?.message ? t(errors.amount.message) : undefined,
              })}
              className="h-14 text-lg"
            />
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            id="recurring-currency"
            label={t('recurring.currency')}
            options={supportedCurrencyOptions()}
            {...definedProperties({
              error: errors.currency?.message ? t(errors.currency.message) : undefined,
            })}
            {...definedProperties(register('currency'))}
          />
          <Select
            id="recurring-wallet"
            label={t(type === 'transfer' ? 'recurring.sourceWallet' : 'recurring.wallet')}
            options={walletOptions}
            placeholder={t('recurring.selectWallet')}
            {...definedProperties({
              error: errors.walletId?.message ? t(errors.walletId.message) : undefined,
            })}
            {...definedProperties(register('walletId'))}
            onChange={(event) => {
              register('walletId').onChange(event);
              const wallet = activeWallets.find((item) => item.id === event.target.value);
              if (wallet) setValue('currency', wallet.currency);
              if (destinationWalletId === event.target.value) {
                setValue(
                  'destinationWalletId',
                  activeWallets.find((item) => item.id !== event.target.value)?.id,
                );
              }
            }}
          />
          {type === 'transfer' ? (
            <Select
              id="recurring-destination"
              label={t('recurring.destinationWallet')}
              options={destinationOptions}
              placeholder={t('recurring.selectDestination')}
              {...definedProperties({
                error: errors.destinationWalletId?.message
                  ? t(errors.destinationWalletId.message)
                  : undefined,
              })}
              {...definedProperties(register('destinationWalletId'))}
            />
          ) : (
            <Select
              id="recurring-category"
              label={t('recurring.category')}
              options={categoryOptions}
              placeholder={t('recurring.selectCategory')}
              {...definedProperties({
                error: errors.categoryId?.message ? t(errors.categoryId.message) : undefined,
              })}
              {...definedProperties(register('categoryId'))}
            />
          )}
          <Select
            id="recurring-frequency"
            label={t('recurring.frequency')}
            options={(['daily', 'weekly', 'monthly', 'yearly'] as RecurrenceFrequency[]).map(
              (frequency) => ({
                value: frequency,
                label: t(`recurring.frequencies.${frequency}`),
              }),
            )}
            {...definedProperties({
              error: errors.frequency?.message ? t(errors.frequency.message) : undefined,
            })}
            {...definedProperties(register('frequency'))}
          />
          <Input
            id="recurring-interval"
            type="number"
            label={t('recurring.interval')}
            hint={t('recurring.intervalHint')}
            {...definedProperties({
              error: errors.interval?.message ? t(errors.interval.message, { max: 99 }) : undefined,
            })}
            {...definedProperties(register('interval', { valueAsNumber: true, min: 1, max: 99 }))}
          />
          <DatePicker
            id="recurring-start-date"
            label={t('recurring.startDate')}
            {...definedProperties({
              error: errors.startDate?.message ? t(errors.startDate.message) : undefined,
            })}
            {...definedProperties(register('startDate'))}
          />
          <DatePicker
            id="recurring-end-date"
            label={t('recurring.endDate')}
            hint={t('recurring.endDateHint')}
            {...definedProperties({
              error: errors.endDate?.message ? t(errors.endDate.message) : undefined,
            })}
            {...definedProperties(register('endDate', { min: startDate }))}
          />
        </div>

        <Switch
          id="recurring-auto-post"
          checked={autoPost}
          onCheckedChange={(checked) => setValue('autoPost', checked, { shouldDirty: true })}
          label={t('recurring.autoPost')}
          description={t('recurring.autoPostHint')}
        />

        <Textarea
          id="recurring-note"
          label={t('recurring.note')}
          placeholder={t('recurring.notePlaceholder')}
          {...definedProperties({
            error: errors.note?.message ? t(errors.note.message, { max: 500 }) : undefined,
          })}
          {...definedProperties(register('note'))}
        />
      </form>
    </PlanningEditor>
  );
}

export function RecurringFormLoading({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t('recurring.createTitle')}
      description={t('recurring.editorDescription')}
    >
      <div className="space-y-4" aria-label={t('common.loading')}>
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    </PlanningEditor>
  );
}
