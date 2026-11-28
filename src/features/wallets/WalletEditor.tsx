import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useMoney } from '@/hooks/useMoney';
import {
  currencyDefinitions,
  getCurrencyFractionDigits,
  isSupportedCurrency,
} from '@/lib/currency';
import { getDefaultLabel } from '@/lib/defaults';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { createWallet, updateWallet, type WalletInput } from '@/lib/wallet-service';
import { useAuthStore } from '@/store/authStore';
import type { Wallet, WalletType } from '@/types';
import { FinanceColorPicker, FinanceIconPicker } from '@/features/finance-shared/FinanceVisuals';
import { financeColorOptions } from '@/features/finance-shared/financeOptions';

const walletTypes: WalletType[] = ['cash', 'bank', 'e_wallet', 'savings', 'other'];

const walletSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'wallets.validation.nameRequired')
      .max(60, 'wallets.validation.nameTooLong'),
    type: z.enum(walletTypes),
    currency: z.custom<string>(
      (value) => typeof value === 'string' && isSupportedCurrency(value),
      'wallets.validation.currencyRequired',
    ),
    openingBalance: z.number('wallets.validation.openingBalanceRequired'),
    color: z.string().regex(/^#[0-9a-f]{6}$/i, 'wallets.validation.colorRequired'),
    icon: z.string().min(1, 'wallets.validation.iconRequired'),
  })
  .superRefine((values, context) => {
    if (!Number.isFinite(values.openingBalance)) {
      context.addIssue({
        code: 'custom',
        path: ['openingBalance'],
        message: 'wallets.validation.openingBalanceInvalid',
      });
      return;
    }
    const openingBalanceMinor = Math.round(
      values.openingBalance * 10 ** getCurrencyFractionDigits(values.currency),
    );
    if (!Number.isSafeInteger(openingBalanceMinor)) {
      context.addIssue({
        code: 'custom',
        path: ['openingBalance'],
        message: 'wallets.validation.openingBalanceTooLarge',
      });
    }
  });

type WalletValues = z.infer<typeof walletSchema>;

export interface WalletEditorProps {
  open: boolean;
  wallet?: Wallet;
  hasTransactions: boolean;
  onClose: () => void;
}

export function WalletEditor({ open, wallet, hasTransactions, onClose }: WalletEditorProps) {
  const { t } = useTranslation();
  const { displayCurrency } = useMoney();
  const user = useAuthStore((state) => state.user);
  const [serverError, setServerError] = useState<string>();
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<WalletValues>({
    resolver: zodResolver(walletSchema),
    defaultValues: {
      name: wallet ? getDefaultLabel(wallet.name, t) : '',
      type: wallet?.type ?? 'cash',
      currency: wallet?.currency ?? displayCurrency,
      openingBalance: wallet
        ? wallet.openingBalanceMinor / 10 ** getCurrencyFractionDigits(wallet.currency)
        : 0,
      color: wallet?.color ?? financeColorOptions[0],
      icon: wallet?.icon ?? 'wallet',
    },
  });
  const currency = useWatch({ control, name: 'currency' });
  const currencyLocked = Boolean(wallet && hasTransactions);
  const errorProps = (message: string | undefined) => (message ? { error: t(message) } : {});

  const submit = async (values: WalletValues) => {
    if (!user) return;
    setServerError(undefined);
    const name =
      wallet && values.name === getDefaultLabel(wallet.name, t) ? wallet.name : values.name;
    const input: WalletInput = {
      name,
      type: values.type,
      currency: values.currency,
      openingBalanceMinor: Math.round(
        values.openingBalance * 10 ** getCurrencyFractionDigits(values.currency),
      ),
      color: values.color,
      icon: values.icon,
    };

    try {
      if (wallet) await updateWallet(user.id, wallet.id, input);
      else await createWallet(user.id, input);
      toast.success(t(wallet ? 'wallets.updated' : 'wallets.created'));
      onClose();
    } catch (error) {
      const messageKey = getFinanceErrorMessage(error);
      setServerError(messageKey);
      if (messageKey === 'finance.errors.WALLET_CURRENCY_LOCKED') {
        setError('currency', { type: 'server', message: messageKey });
      }
      toast.error(t(messageKey));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t(wallet ? 'wallets.editTitle' : 'wallets.createTitle')}
      description={t(wallet ? 'wallets.editDescription' : 'wallets.createDescription')}
      size="lg"
    >
      <form className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
        {serverError && (
          <p
            role="alert"
            className="rounded-xl border border-expense-200 bg-expense-50 px-4 py-3 text-sm text-expense-700 dark:border-expense-500/30 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {t(serverError)}
          </p>
        )}
        <Input
          id="wallet-name"
          label={t('wallets.name')}
          placeholder={t('wallets.namePlaceholder')}
          maxLength={60}
          autoComplete="off"
          autoFocus
          required
          {...errorProps(errors.name?.message)}
          {...register('name')}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            id="wallet-type"
            label={t('wallets.type')}
            options={walletTypes.map((type) => ({
              value: type,
              label: t(`wallets.types.${type}`),
            }))}
            {...errorProps(errors.type?.message)}
            {...register('type')}
          />
          <Select
            id="wallet-currency"
            label={t('wallets.currency')}
            options={currencyDefinitions.map(({ code }) => ({
              value: code,
              label: `${code} · ${t(`currencies.names.${code}`)}`,
            }))}
            disabled={currencyLocked}
            {...(currencyLocked ? { hint: t('wallets.errors.WALLET_CURRENCY_LOCKED') } : {})}
            {...errorProps(errors.currency?.message)}
            {...register('currency')}
          />
        </div>

        <Controller
          control={control}
          name="openingBalance"
          render={({ field }) => (
            <CurrencyInput
              id="wallet-opening-balance"
              label={t('wallets.openingBalance')}
              hint={t('wallets.openingBalanceHint')}
              currency={currency}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              ref={field.ref}
              autoComplete="off"
              required
              {...errorProps(errors.openingBalance?.message)}
            />
          )}
        />

        <Controller
          control={control}
          name="icon"
          render={({ field }) => (
            <FinanceIconPicker
              namespace="wallets"
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              {...errorProps(errors.icon?.message)}
            />
          )}
        />
        <Controller
          control={control}
          name="color"
          render={({ field }) => (
            <FinanceColorPicker
              namespace="wallets"
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              {...errorProps(errors.color?.message)}
            />
          )}
        />

        <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {t(wallet ? 'common.save' : 'wallets.create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
