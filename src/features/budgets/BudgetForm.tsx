import { useState } from 'react';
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
import { useMoney } from '@/hooks/useMoney';
import { isSupportedCurrency } from '@/lib/currency';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { createBudget, updateBudget, type BudgetInput } from '@/lib/budget-service';
import { useAuthStore } from '@/store/authStore';
import type { Budget, Category, Wallet } from '@/types';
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

const budgetSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'budgets.validation.nameRequired')
      .max(80, 'budgets.validation.nameTooLong'),
    categoryId: z.string().min(1, 'budgets.validation.categoryRequired'),
    walletId: z.string().optional(),
    amount: z
      .number('budgets.validation.amountRequired')
      .positive('budgets.validation.amountPositive'),
    currency: z
      .string()
      .refine(
        (value): boolean => isSupportedCurrency(value),
        'budgets.validation.currencyRequired',
      ),
    startDate: z.string().refine(isValidDateKey, 'budgets.validation.startDateInvalid'),
  })
  .superRefine((values, context) => {
    const amountMinor = majorToMinor(values.amount, values.currency);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'budgets.validation.amountTooSmall',
      });
    }
  });

type BudgetValues = z.infer<typeof budgetSchema>;

interface BudgetFormProps {
  open: boolean;
  wallets: readonly Wallet[];
  categories: readonly Category[];
  existing?: Budget;
  onClose: () => void;
  onSaved?: () => void;
}

export function BudgetForm({
  open,
  wallets,
  categories,
  existing,
  onClose,
  onSaved,
}: BudgetFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [serverError, setServerError] = useState<string>();
  const expenseCategories = categories.filter(
    (category) => !category.deletedAt && category.kind === 'expense',
  );
  const initialCategory =
    expenseCategories.find((category) => category.id === existing?.categoryId) ??
    expenseCategories.find((category) => !category.parentId);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<BudgetValues>({
    resolver: zodResolver(budgetSchema),
    defaultValues: {
      name: existing?.name ?? '',
      categoryId: existing?.categoryId ?? initialCategory?.id ?? '',
      walletId: existing?.walletId ?? '',
      ...(existing ? { amount: minorToMajor(existing.amountMinor, existing.currency) } : {}),
      currency: existing?.currency ?? money.baseCurrency,
      startDate: existing?.startDate ?? todayDate(),
    },
  });
  const currency = useWatch({ control, name: 'currency' }) ?? money.baseCurrency;
  const title = t(existing ? 'budgets.editTitle' : 'budgets.createTitle');
  const description = t('budgets.editorDescription');

  const submit: SubmitHandler<BudgetValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    const input: BudgetInput = {
      name: values.name.trim(),
      categoryId: values.categoryId,
      periodType: 'monthly',
      amountMinor: majorToMinor(values.amount, values.currency),
      currency: values.currency,
      startDate: values.startDate,
      rolloverEnabled: existing?.rolloverEnabled ?? false,
      walletId: values.walletId ?? '',
    };
    try {
      if (existing) await updateBudget(user.id, existing.id, input);
      else await createBudget(user.id, input);
      toast.success(t(existing ? 'budgets.updated' : 'budgets.created'));
      onSaved?.();
      onClose();
    } catch (error) {
      const messageKey = getFinanceErrorMessage(error);
      setServerError(messageKey);
      toast.error(t(messageKey));
    }
  };

  if (expenseCategories.length === 0) {
    return (
      <PlanningEditor
        open={open}
        onClose={onClose}
        title={title}
        description={description}
        size="md"
      >
        <EmptyState
          title={t('budgets.noCategoryTitle')}
          description={t('budgets.noCategoryDescription')}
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
          <Button type="submit" form="budget-form" loading={isSubmitting}>
            {t('budgets.save')}
          </Button>
        </>
      }
    >
      <form id="budget-form" className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
        {serverError && (
          <p
            role="alert"
            className="rounded-2xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {t(serverError)}
          </p>
        )}
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <CurrencyInput
              id="budget-amount"
              label={t('budgets.amount')}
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
        <Input
          id="budget-name"
          label={t('budgets.name')}
          placeholder={t('budgets.namePlaceholder')}
          {...definedProperties({
            error: errors.name?.message ? t(errors.name.message, { max: 80 }) : undefined,
          })}
          {...definedProperties(register('name', { maxLength: 80 }))}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            id="budget-category"
            label={t('budgets.category')}
            options={expenseCategories.map((category) => ({
              value: category.id,
              label: categoryLabel(category, categories, t),
            }))}
            placeholder={t('budgets.selectCategory')}
            {...definedProperties({
              error: errors.categoryId?.message ? t(errors.categoryId.message) : undefined,
            })}
            {...definedProperties(register('categoryId'))}
          />
          <Select
            id="budget-wallet"
            label={t('budgets.wallet')}
            hint={t('budgets.walletHint')}
            options={wallets
              .filter((wallet) => !wallet.deletedAt)
              .map((wallet) => ({
                value: wallet.id,
                label: `${walletLabel(wallet, t)} · ${wallet.currency}${
                  wallet.isArchived ? ` · ${t('budgets.archivedWallet')}` : ''
                }`,
              }))}
            placeholder={t('budgets.allWallets')}
            {...definedProperties(register('walletId'))}
          />
          <Select
            id="budget-currency"
            label={t('budgets.currency')}
            hint={t('budgets.currencyHint')}
            options={supportedCurrencyOptions()}
            {...definedProperties({
              error: errors.currency?.message ? t(errors.currency.message) : undefined,
            })}
            {...definedProperties(register('currency'))}
          />
          <DatePicker
            id="budget-start-date"
            label={t('budgets.month')}
            hint={t('budgets.monthHint')}
            {...definedProperties({
              error: errors.startDate?.message ? t(errors.startDate.message) : undefined,
            })}
            {...definedProperties(register('startDate'))}
          />
        </div>
        <div className="rounded-2xl border border-line bg-surface-muted/60 p-4">
          <p className="text-sm font-semibold text-content">{t('budgets.period')}</p>
          <p className="mt-1 text-xs leading-5 text-content-muted">{t('budgets.periodHint')}</p>
        </div>
      </form>
    </PlanningEditor>
  );
}

export function BudgetFormLoading({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t('budgets.createTitle')}
      description={t('budgets.editorDescription')}
    >
      <div className="space-y-4" aria-label={t('common.loading')}>
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    </PlanningEditor>
  );
}
