import { useState, type ChangeEvent } from 'react';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowDownLeft, ArrowUpRight, Info, WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useMoney } from '@/hooks/useMoney';
import { isSupportedCurrency, convertMoney } from '@/lib/currency';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { createDebt, updateDebt, type DebtInput } from '@/lib/debt-service';
import { useAuthStore } from '@/store/authStore';
import type { Debt, DebtContact, DebtDirection, Wallet } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  definedProperties,
  isValidDateKey,
  majorToMinor,
  minorToMajor,
  supportedCurrencyOptions,
  todayDate,
  walletLabel,
} from '@/features/planning-shared/planning-utils';
import { cn } from '@/lib/utils';

const debtSchema = z
  .object({
    direction: z.enum(['receivable', 'payable']),
    name: z
      .string()
      .trim()
      .min(1, 'debts.validation.nameRequired')
      .max(80, 'debts.validation.nameTooLong'),
    phone: z.string().max(30, 'debts.validation.phoneTooLong'),
    contactNotes: z.string().max(500, 'debts.validation.noteTooLong'),
    productType: z.string().max(80, 'debts.validation.productTooLong'),
    description: z.string().max(300, 'debts.validation.descriptionTooLong'),
    notes: z.string().max(500, 'debts.validation.noteTooLong'),
    costPrice: z
      .number('debts.validation.costInvalid')
      .nonnegative('debts.validation.costInvalid')
      .optional(),
    amount: z.number('debts.validation.amountRequired').positive('debts.validation.amountPositive'),
    currency: z
      .string()
      .refine((value): boolean => isSupportedCurrency(value), 'debts.validation.currencyRequired'),
    openedAt: z.string().refine(isValidDateKey, 'debts.validation.openedAtInvalid'),
    dueDate: z
      .string()
      .refine((value) => value === '' || isValidDateKey(value), 'debts.validation.dueDateInvalid'),
    walletId: z.string().min(1, 'debts.validation.walletRequired'),
  })
  .superRefine((values, context) => {
    const amountMinor = majorToMinor(values.amount, values.currency);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'debts.validation.amountTooSmall',
      });
    }
    if (values.costPrice != null) {
      const costMinor = majorToMinor(values.costPrice, values.currency);
      if (!Number.isSafeInteger(costMinor) || costMinor < 0) {
        context.addIssue({
          code: 'custom',
          path: ['costPrice'],
          message: 'debts.validation.costInvalid',
        });
      }
    }
    if (values.dueDate && values.dueDate < values.openedAt) {
      context.addIssue({
        code: 'custom',
        path: ['dueDate'],
        message: 'debts.validation.dueDateBeforeOpened',
      });
    }
  });

type DebtValues = z.infer<typeof debtSchema>;

interface DebtFormProps {
  open: boolean;
  direction: DebtDirection;
  contacts: readonly DebtContact[];
  wallets: readonly Wallet[];
  walletBalances: ReadonlyMap<string, number>;
  existing?: Debt;
  paymentCount?: number;
  initialName?: string;
  onClose: () => void;
}

export function DebtForm({
  open,
  direction,
  contacts,
  wallets,
  walletBalances,
  existing,
  paymentCount = 0,
  initialName,
  onClose,
}: DebtFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [serverError, setServerError] = useState<string>();
  const locked = Boolean(existing && paymentCount > 0);
  const activeWallets = wallets.filter((wallet) => !wallet.deletedAt && !wallet.isArchived);
  const defaultWalletId =
    existing?.walletId && activeWallets.some((wallet) => wallet.id === existing.walletId)
      ? existing.walletId
      : (activeWallets[0]?.id ?? '');
  const initialContact = existing
    ? contacts.find(
        (contact) =>
          contact.id === existing.contactId ||
          contact.name.toLocaleLowerCase() === existing.counterpartyName.toLocaleLowerCase(),
      )
    : undefined;
  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<DebtValues>({
    resolver: zodResolver(debtSchema),
    defaultValues: {
      direction: existing?.direction ?? direction,
      name: existing?.counterpartyName ?? initialName ?? '',
      phone: existing?.phone ?? initialContact?.phone ?? '',
      contactNotes: initialContact?.notes ?? '',
      productType: existing?.productType ?? '',
      description: existing?.description ?? '',
      notes: existing?.notes ?? '',
      ...(existing
        ? { amount: minorToMajor(existing.originalAmountMinor, existing.currency) }
        : {}),
      ...(existing?.costPriceMinor != null
        ? { costPrice: minorToMajor(existing.costPriceMinor, existing.currency) }
        : {}),
      currency: existing?.currency ?? money.baseCurrency,
      openedAt: existing ? existing.openedAt.slice(0, 10) : todayDate(),
      dueDate: existing?.dueDate ?? '',
      walletId: defaultWalletId,
    },
  });
  const formDirection = useWatch({ control, name: 'direction' }) ?? direction;
  const currency = useWatch({ control, name: 'currency' }) ?? money.baseCurrency;
  const amountMajor = useWatch({ control, name: 'amount' });
  const costMajor = useWatch({ control, name: 'costPrice' });
  const walletId = useWatch({ control, name: 'walletId' }) ?? '';
  const selectedWallet = activeWallets.find((wallet) => wallet.id === walletId);
  const profitMinor =
    formDirection === 'receivable' && costMajor != null && amountMajor != null
      ? majorToMinor(amountMajor, currency) - majorToMinor(costMajor, currency)
      : null;
  const openingMinor =
    formDirection === 'payable' || costMajor == null
      ? amountMajor != null
        ? majorToMinor(amountMajor, currency)
        : 0
      : majorToMinor(costMajor, currency);
  const openingInWalletCurrency = selectedWallet
    ? convertMoney(openingMinor, currency, selectedWallet.currency, {
        rates: money.rates,
        rateBaseCurrency: money.baseCurrency,
      })
    : null;
  const selectedWalletBalance = selectedWallet ? (walletBalances.get(selectedWallet.id) ?? 0) : 0;
  const insufficient =
    selectedWallet != null &&
    openingInWalletCurrency != null &&
    openingInWalletCurrency > selectedWalletBalance;
  const typeName = t(`debts.tabs.${formDirection}`);
  const title = existing
    ? t('debts.form.editTitle')
    : t('debts.form.createTitle', { type: typeName });

  const nameRegistration = register('name', { maxLength: 80 });
  const handleNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    void nameRegistration.onChange(event);
    const match = contacts.find(
      (contact) =>
        contact.name.toLocaleLowerCase() === event.currentTarget.value.trim().toLocaleLowerCase(),
    );
    if (!match) return;
    if (!getValues('phone')) setValue('phone', match.phone ?? '');
    if (!getValues('contactNotes')) setValue('contactNotes', match.notes ?? '');
  };

  const currencyRegistration = register('currency', {
    onChange: (event: ChangeEvent<HTMLSelectElement>) => {
      const next = event.currentTarget.value;
      const previous = getValues('currency');
      if (!isSupportedCurrency(next) || previous === next) return;
      const convertField = (field: 'amount' | 'costPrice') => {
        const value = getValues(field);
        if (value == null || !Number.isFinite(value)) return;
        const converted = convertMoney(majorToMinor(value, previous), previous, next, {
          rates: money.rates,
          rateBaseCurrency: money.baseCurrency,
        });
        if (converted != null) {
          setValue(field, minorToMajor(converted, next), { shouldValidate: true });
        }
      };
      convertField('amount');
      convertField('costPrice');
    },
  });

  const submit: SubmitHandler<DebtValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    const input: DebtInput = {
      direction: values.direction,
      counterpartyName: values.name.trim(),
      phone: values.phone.trim(),
      contactNotes: values.contactNotes.trim(),
      productType: values.productType.trim(),
      description: values.description.trim(),
      notes: values.notes.trim(),
      originalAmountMinor: majorToMinor(values.amount, values.currency),
      currency: values.currency,
      openedAt: values.openedAt,
      dueDate: values.dueDate || undefined,
      walletId: values.walletId,
      ...(values.direction === 'receivable' && values.costPrice != null
        ? { costPriceMinor: majorToMinor(values.costPrice, values.currency) }
        : {}),
    };
    const context = { baseCurrency: money.baseCurrency, rates: money.rates };
    try {
      if (existing) await updateDebt(user.id, existing.id, input, context);
      else await createDebt(user.id, input, context);
      toast.success(t(existing ? 'debts.updated' : 'debts.created'));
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
      description={t('debts.form.description')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form="debt-form"
            loading={isSubmitting}
            disabled={activeWallets.length === 0}
          >
            {t('debts.form.save')}
          </Button>
        </>
      }
    >
      <form id="debt-form" className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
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
          name="direction"
          render={({ field }) => (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-content">
                {t('debts.form.direction')}
              </span>
              <div
                className="grid gap-2 sm:grid-cols-2"
                role="radiogroup"
                aria-label={t('debts.form.direction')}
              >
                {(['receivable', 'payable'] as const).map((option) => {
                  const Icon = option === 'receivable' ? ArrowDownLeft : ArrowUpRight;
                  const active = field.value === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={locked}
                      onClick={() => {
                        field.onChange(option);
                        if (option === 'payable') setValue('costPrice', undefined);
                      }}
                      className={cn(
                        'flex min-h-12 items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none',
                        active
                          ? option === 'receivable'
                            ? 'border-income-400 bg-income-50 text-income-800 ring-1 ring-income-300 dark:bg-income-500/15 dark:text-income-200 dark:ring-income-500/30'
                            : 'border-expense-400 bg-expense-50 text-expense-800 ring-1 ring-expense-300 dark:bg-expense-500/15 dark:text-expense-200 dark:ring-expense-500/30'
                          : 'border-line bg-surface text-content-muted hover:bg-surface-muted',
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {t(`debts.form.directions.${option}`)}
                    </button>
                  );
                })}
              </div>
              {locked && (
                <p className="flex items-center gap-1.5 text-xs text-content-muted">
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('debts.form.directionLockedHint')}
                </p>
              )}
            </div>
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="debt-name"
            label={t('debts.form.contactName')}
            placeholder={t('debts.form.contactPlaceholder')}
            hint={t('debts.form.contactHint')}
            list="debt-contact-options"
            autoComplete="off"
            {...definedProperties({
              error: errors.name?.message ? t(errors.name.message) : undefined,
            })}
            {...nameRegistration}
            onChange={handleNameChange}
          />
          <datalist id="debt-contact-options">
            {contacts.map((contact) => (
              <option key={contact.id} value={contact.name}>
                {contact.phone ?? ''}
              </option>
            ))}
          </datalist>
          <Input
            id="debt-phone"
            label={t('debts.form.phone')}
            inputMode="tel"
            autoComplete="tel"
            hint={t('debts.form.phoneHint')}
            {...definedProperties({
              error: errors.phone?.message ? t(errors.phone.message) : undefined,
            })}
            {...definedProperties(register('phone', { maxLength: 30 }))}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="debt-product"
            label={t('debts.form.productType')}
            placeholder={t('debts.form.productPlaceholder')}
            {...definedProperties({
              error: errors.productType?.message ? t(errors.productType.message) : undefined,
            })}
            {...definedProperties(register('productType', { maxLength: 80 }))}
          />
          <Select
            id="debt-currency"
            label={t('debts.form.currency')}
            options={supportedCurrencyOptions()}
            {...definedProperties({
              hint: locked ? t('debts.form.currencyLockedHint') : undefined,
              error: errors.currency?.message ? t(errors.currency.message) : undefined,
            })}
            {...currencyRegistration}
            disabled={locked}
          />
        </div>

        <div className="rounded-2xl border border-line bg-surface-muted/50 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={control}
              name="amount"
              render={({ field }) => (
                <CurrencyInput
                  id="debt-amount"
                  label={t(
                    formDirection === 'receivable'
                      ? 'debts.form.amountReceivable'
                      : 'debts.form.amountPayable',
                  )}
                  hint={t('debts.form.amountHint')}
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
            {formDirection === 'receivable' && (
              <Controller
                control={control}
                name="costPrice"
                render={({ field }) => (
                  <CurrencyInput
                    id="debt-cost"
                    label={t('debts.form.costPrice')}
                    hint={t('debts.form.costPriceHint')}
                    currency={currency}
                    value={field.value ?? null}
                    onValueChange={field.onChange}
                    onBlur={field.onBlur}
                    ref={field.ref}
                    {...definedProperties({
                      error: errors.costPrice?.message ? t(errors.costPrice.message) : undefined,
                    })}
                  />
                )}
              />
            )}
          </div>
          {formDirection === 'receivable' && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2.5 ring-1 ring-line">
              <span className="text-xs font-semibold text-content-muted">
                {t('debts.form.profitPreview')}
              </span>
              {profitMinor == null ? (
                <span className="text-sm font-semibold text-content-muted">
                  {t('debts.form.noMarkup')}
                </span>
              ) : (
                <span
                  className={cn(
                    'text-sm font-bold tabular-nums',
                    profitMinor >= 0
                      ? 'text-income-700 dark:text-income-300'
                      : 'text-expense-700 dark:text-expense-300',
                  )}
                >
                  {money.format(profitMinor, currency)}
                </span>
              )}
            </div>
          )}
        </div>

        <Select
          id="debt-wallet"
          label={
            formDirection === 'receivable'
              ? t('debts.form.walletReceivable')
              : t('debts.form.walletPayable')
          }
          options={activeWallets.map((wallet) => ({
            value: wallet.id,
            label: `${walletLabel(wallet, t)} · ${money.format(
              walletBalances.get(wallet.id) ?? 0,
              wallet.currency,
            )}`,
          }))}
          {...definedProperties({
            hint:
              formDirection === 'receivable'
                ? t('debts.form.walletHintReceivable')
                : t('debts.form.walletHintPayable'),
            placeholder: activeWallets.length === 0 ? t('debts.form.noWallet') : undefined,
            error: errors.walletId?.message ? t(errors.walletId.message) : undefined,
          })}
          {...register('walletId')}
        />
        {activeWallets.length === 0 && (
          <p className="flex items-center gap-2 rounded-2xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">
            <WalletCards className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('debts.form.noWallet')}
          </p>
        )}
        {insufficient && selectedWallet && openingInWalletCurrency != null && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-2xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200"
          >
            <WalletCards className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {t('debts.form.insufficientWallet', {
                wallet: walletLabel(selectedWallet, t),
                amount: money.format(selectedWalletBalance, selectedWallet.currency),
              })}
            </span>
          </p>
        )}

        <Input
          id="debt-description"
          label={t('debts.form.descriptionLabel')}
          placeholder={t('debts.form.descriptionPlaceholder')}
          {...definedProperties({
            error: errors.description?.message ? t(errors.description.message) : undefined,
          })}
          {...definedProperties(register('description', { maxLength: 300 }))}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <DatePicker
            id="debt-opened-at"
            label={t('debts.form.openedAt')}
            {...definedProperties({
              error: errors.openedAt?.message ? t(errors.openedAt.message) : undefined,
            })}
            {...register('openedAt')}
          />
          <DatePicker
            id="debt-due-date"
            label={t('debts.form.dueDate')}
            hint={t('debts.form.dueDateHint')}
            {...definedProperties({
              error: errors.dueDate?.message ? t(errors.dueDate.message) : undefined,
            })}
            {...register('dueDate')}
          />
        </div>

        <Textarea
          id="debt-contact-notes"
          label={t('debts.form.contactNotes')}
          placeholder={t('debts.form.contactNotesPlaceholder')}
          rows={2}
          {...definedProperties({
            error: errors.contactNotes?.message ? t(errors.contactNotes.message) : undefined,
          })}
          {...definedProperties(register('contactNotes', { maxLength: 500 }))}
        />
        <Textarea
          id="debt-notes"
          label={t('debts.form.notes')}
          placeholder={t('debts.form.notesPlaceholder')}
          rows={2}
          {...definedProperties({
            error: errors.notes?.message ? t(errors.notes.message) : undefined,
          })}
          {...definedProperties(register('notes', { maxLength: 500 }))}
        />
      </form>
    </PlanningEditor>
  );
}
