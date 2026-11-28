import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useMoney } from '@/hooks/useMoney';
import { getDebtBalance, getMaxPaymentMinor } from '@/lib/debt-calculations';
import { convertMoney } from '@/lib/currency';
import { createDebtPayment, updateDebtPayment, type DebtPaymentInput } from '@/lib/debt-service';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { getLocalDateKey } from '@/lib/date-time';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import type { Debt, DebtPayment, Wallet } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  definedProperties,
  isValidDateKey,
  majorToMinor,
  minorToMajor,
  todayDate,
  walletLabel,
} from '@/features/planning-shared/planning-utils';

interface PaymentFormProps {
  open: boolean;
  debt: Debt;
  payments: readonly DebtPayment[];
  wallets: readonly Wallet[];
  walletBalances: ReadonlyMap<string, number>;
  existing?: DebtPayment;
  onClose: () => void;
}

export function PaymentForm({
  open,
  debt,
  payments,
  wallets,
  walletBalances,
  existing,
  onClose,
}: PaymentFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [serverError, setServerError] = useState<string>();
  const activeWallets = wallets.filter((wallet) => !wallet.deletedAt && !wallet.isArchived);
  const maxMinor = getMaxPaymentMinor(debt, payments, existing?.id);
  const currentBalance = getDebtBalance(debt, payments).outstandingMinor;
  const payable = debt.direction === 'payable';
  const defaultWalletId =
    existing?.walletId ??
    (debt.walletId && activeWallets.some((wallet) => wallet.id === debt.walletId)
      ? debt.walletId
      : activeWallets[0]?.id) ??
    '';

  const schema = useMemo(
    () =>
      z
        .object({
          amount: z
            .number('debts.validation.amountRequired')
            .positive('debts.validation.amountPositive'),
          paidAt: z.string().refine(isValidDateKey, 'debts.validation.dateInvalid'),
          walletId: z.string().min(1, 'debts.validation.walletRequired'),
          note: z.string().max(500, 'debts.validation.noteTooLong'),
        })
        .superRefine((values, context) => {
          const amountMinor = majorToMinor(values.amount, debt.currency);
          if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
            context.addIssue({
              code: 'custom',
              path: ['amount'],
              message: 'debts.validation.amountTooSmall',
            });
          } else if (amountMinor > maxMinor) {
            context.addIssue({
              code: 'custom',
              path: ['amount'],
              message: 'debts.validation.overpay',
            });
          }
        }),
    [debt.currency, maxMinor],
  );
  type PaymentValues = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PaymentValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: minorToMajor(existing?.amountMinor ?? maxMinor, debt.currency),
      paidAt: existing ? getLocalDateKey(existing.paidAt) : todayDate(),
      walletId: defaultWalletId,
      note: existing?.note ?? '',
    },
  });
  const amountMajor = useWatch({ control, name: 'amount' });
  const selectedWalletId = useWatch({ control, name: 'walletId' }) ?? '';
  const selectedWallet = activeWallets.find((wallet) => wallet.id === selectedWalletId);
  const amountMinor =
    amountMajor != null && Number.isFinite(amountMajor)
      ? majorToMinor(amountMajor, debt.currency)
      : 0;
  const paymentInWalletCurrency = selectedWallet
    ? convertMoney(amountMinor, debt.currency, selectedWallet.currency, {
        rates: money.rates,
        rateBaseCurrency: money.baseCurrency,
      })
    : null;
  const selectedWalletBalance = selectedWallet ? (walletBalances.get(selectedWallet.id) ?? 0) : 0;
  const insufficient =
    payable &&
    selectedWallet != null &&
    paymentInWalletCurrency != null &&
    paymentInWalletCurrency > selectedWalletBalance;
  const afterPaymentMinor = Math.max(
    0,
    getDebtBalance(
      debt,
      payments.filter((payment) => payment.id !== existing?.id),
    ).outstandingMinor - amountMinor,
  );

  const submit: SubmitHandler<PaymentValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    const input: DebtPaymentInput = {
      amountMinor: majorToMinor(values.amount, debt.currency),
      paidAt: values.paidAt,
      walletId: values.walletId,
      note: values.note.trim(),
    };
    try {
      if (existing)
        await updateDebtPayment(user.id, existing.id, input, {
          baseCurrency: money.baseCurrency,
          rates: money.rates,
        });
      else
        await createDebtPayment(user.id, debt.id, input, {
          baseCurrency: money.baseCurrency,
          rates: money.rates,
        });
      toast.success(t(existing ? 'debts.payment.updated' : 'debts.payment.created'));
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
      title={t(existing ? 'debts.payment.editTitle' : 'debts.payment.createTitle')}
      description={t('debts.payment.description')}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form="debt-payment-form"
            loading={isSubmitting}
            disabled={activeWallets.length === 0}
          >
            {t('debts.payment.save')}
          </Button>
        </>
      }
    >
      <form id="debt-payment-form" className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
        {serverError && (
          <p
            role="alert"
            className="rounded-2xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {t(serverError)}
          </p>
        )}
        <div className="rounded-2xl border border-line bg-surface-muted/50 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-content-muted">
              {t('debts.payment.remaining')}
            </span>
            <span className="text-sm font-bold tabular-nums text-content">
              {money.format(currentBalance, debt.currency)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-content-muted">
              {t('debts.payment.afterPayment')}
            </span>
            <span
              className={cn(
                'text-sm font-bold tabular-nums',
                afterPaymentMinor === 0 ? 'text-income-700 dark:text-income-300' : 'text-content',
              )}
            >
              {money.format(afterPaymentMinor, debt.currency)}
            </span>
          </div>
        </div>
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <CurrencyInput
              id="debt-payment-amount"
              label={t('debts.payment.amount')}
              hint={t('debts.payment.amountHint', {
                amount: money.format(maxMinor, debt.currency),
              })}
              currency={debt.currency}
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
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            setValue('amount', minorToMajor(maxMinor, debt.currency), {
              shouldValidate: true,
            })
          }
          disabled={maxMinor <= 0}
        >
          {t('debts.payment.full')}
        </Button>
        <DatePicker
          id="debt-payment-date"
          label={t('debts.payment.paidAt')}
          {...definedProperties({
            error: errors.paidAt?.message ? t(errors.paidAt.message) : undefined,
          })}
          {...register('paidAt')}
        />
        <Select
          id="debt-payment-wallet"
          label={t(payable ? 'debts.payment.walletPayable' : 'debts.payment.walletReceivable')}
          options={activeWallets.map((wallet) => ({
            value: wallet.id,
            label: `${walletLabel(wallet, t)} · ${wallet.currency}`,
          }))}
          {...definedProperties({
            placeholder: activeWallets.length === 0 ? t('debts.payment.noWallet') : undefined,
            error: errors.walletId?.message ? t(errors.walletId.message) : undefined,
          })}
          {...register('walletId')}
        />
        {activeWallets.length === 0 && (
          <p className="flex items-center gap-2 rounded-2xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">
            <WalletCards className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('debts.payment.noWallet')}
          </p>
        )}
        {insufficient && selectedWallet && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-2xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200"
          >
            <WalletCards className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {t('debts.payment.insufficientWallet', {
                wallet: walletLabel(selectedWallet, t),
                amount: money.format(selectedWalletBalance, selectedWallet.currency),
              })}
            </span>
          </p>
        )}
        <Textarea
          id="debt-payment-note"
          label={t('debts.payment.note')}
          placeholder={t('debts.payment.notePlaceholder')}
          rows={2}
          {...definedProperties({
            error: errors.note?.message ? t(errors.note.message) : undefined,
          })}
          {...definedProperties(register('note', { maxLength: 500 }))}
        />
      </form>
    </PlanningEditor>
  );
}
