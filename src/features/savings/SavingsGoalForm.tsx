import { useState } from 'react';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useMoney } from '@/hooks/useMoney';
import { isSupportedCurrency } from '@/lib/currency';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { createSavingsGoal, updateSavingsGoal, type SavingsGoalInput } from '@/lib/savings-service';
import { useAuthStore } from '@/store/authStore';
import type { SavingsGoal, Wallet } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  definedProperties,
  isValidDateKey,
  majorToMinor,
  minorToMajor,
  supportedCurrencyOptions,
  walletLabel,
} from '@/features/planning-shared/planning-utils';

const savingsGoalSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'savings.validation.nameRequired')
      .max(80, 'savings.validation.nameTooLong'),
    targetAmount: z
      .number('savings.validation.amountRequired')
      .positive('savings.validation.amountPositive'),
    currency: z
      .string()
      .refine(
        (value): boolean => isSupportedCurrency(value),
        'savings.validation.currencyRequired',
      ),
    walletId: z.string().optional(),
    targetDate: z
      .string()
      .refine(
        (value) => value === '' || isValidDateKey(value),
        'savings.validation.targetDateInvalid',
      )
      .optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'savings.validation.colorInvalid'),
  })
  .superRefine((values, context) => {
    const targetAmountMinor = majorToMinor(values.targetAmount, values.currency);
    if (!Number.isSafeInteger(targetAmountMinor) || targetAmountMinor <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['targetAmount'],
        message: 'savings.validation.amountTooSmall',
      });
    }
  });

type SavingsGoalValues = z.infer<typeof savingsGoalSchema>;

interface SavingsGoalFormProps {
  open: boolean;
  wallets: readonly Wallet[];
  existing?: SavingsGoal;
  contributionCount: number;
  onClose: () => void;
  onSaved?: () => void;
}

export function SavingsGoalForm({
  open,
  wallets,
  existing,
  contributionCount,
  onClose,
  onSaved,
}: SavingsGoalFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [serverError, setServerError] = useState<string>();
  const currencyLocked = Boolean(existing && contributionCount > 0);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<SavingsGoalValues>({
    resolver: zodResolver(savingsGoalSchema),
    defaultValues: {
      name: existing?.name ?? '',
      ...(existing
        ? { targetAmount: minorToMajor(existing.targetAmountMinor, existing.currency) }
        : {}),
      currency: existing?.currency ?? money.baseCurrency,
      walletId: existing?.walletId ?? '',
      targetDate: existing?.targetDate ?? '',
      color: existing?.color ?? '#6366f1',
    },
  });
  const currency = useWatch({ control, name: 'currency' }) ?? money.baseCurrency;
  const title = t(existing ? 'savings.editTitle' : 'savings.createTitle');

  const submit: SubmitHandler<SavingsGoalValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    const input: SavingsGoalInput = {
      name: values.name.trim(),
      targetAmountMinor: majorToMinor(values.targetAmount, values.currency),
      currency: values.currency,
      color: values.color,
      walletId: values.walletId ?? '',
      targetDate: values.targetDate ?? '',
    };
    try {
      if (existing) await updateSavingsGoal(user.id, existing.id, input);
      else await createSavingsGoal(user.id, input);
      toast.success(t(existing ? 'savings.updated' : 'savings.created'));
      onSaved?.();
      onClose();
    } catch (error) {
      const messageKey = getFinanceErrorMessage(error);
      setServerError(messageKey);
      toast.error(t(messageKey));
    }
  };

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={title}
      description={t('savings.editorDescription')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="savings-goal-form" loading={isSubmitting}>
            {t('savings.save')}
          </Button>
        </>
      }
    >
      <form id="savings-goal-form" className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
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
          name="targetAmount"
          render={({ field }) => (
            <CurrencyInput
              id="savings-target-amount"
              label={t('savings.targetAmount')}
              currency={currency}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              ref={field.ref}
              {...definedProperties({
                error: errors.targetAmount?.message ? t(errors.targetAmount.message) : undefined,
              })}
              className="h-14 text-lg"
            />
          )}
        />
        <Input
          id="savings-name"
          label={t('savings.name')}
          placeholder={t('savings.namePlaceholder')}
          {...definedProperties({
            error: errors.name?.message ? t(errors.name.message, { max: 80 }) : undefined,
          })}
          {...definedProperties(register('name', { maxLength: 80 }))}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            id="savings-currency"
            label={t('savings.currency')}
            hint={currencyLocked ? t('savings.currencyLockedHint') : t('savings.currencyHint')}
            options={supportedCurrencyOptions()}
            {...definedProperties({
              error: errors.currency?.message ? t(errors.currency.message) : undefined,
            })}
            {...definedProperties(register('currency', { disabled: currencyLocked }))}
          />
          <Select
            id="savings-wallet"
            label={t('savings.wallet')}
            hint={t('savings.walletHint')}
            options={wallets
              .filter((wallet) => !wallet.deletedAt)
              .map((wallet) => ({
                value: wallet.id,
                label: `${walletLabel(wallet, t)} · ${wallet.currency}${
                  wallet.isArchived ? ` · ${t('savings.archivedWallet')}` : ''
                }`,
              }))}
            placeholder={t('savings.noWallet')}
            {...definedProperties(register('walletId'))}
          />
          <DatePicker
            id="savings-target-date"
            label={t('savings.targetDate')}
            hint={t('savings.targetDateHint')}
            {...definedProperties({
              error: errors.targetDate?.message ? t(errors.targetDate.message) : undefined,
            })}
            {...definedProperties(register('targetDate'))}
          />
          <Input
            id="savings-color"
            type="color"
            label={t('savings.color')}
            hint={t('savings.colorHint')}
            {...definedProperties({
              error: errors.color?.message ? t(errors.color.message) : undefined,
            })}
            className="h-12 cursor-pointer p-1.5"
            {...definedProperties(register('color'))}
          />
        </div>
      </form>
    </PlanningEditor>
  );
}
