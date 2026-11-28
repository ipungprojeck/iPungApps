import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Info } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useMoney } from '@/hooks/useMoney';
import {
  createBusinessSale,
  updateBusinessSale,
  type BusinessSaleInput,
} from '@/lib/business-service';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { useAuthStore } from '@/store/authStore';
import type { BusinessItem, BusinessSale, SalePaymentStatus, Wallet } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  definedProperties,
  isValidDateKey,
  majorToMinor,
  minorToMajor,
  todayDate,
  walletLabel,
} from '@/features/planning-shared/planning-utils';

const PAYMENT_STATUSES: SalePaymentStatus[] = ['paid', 'pending', 'partial'];

function addDays(dateKey: string, days: number): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

interface SaleFormProps {
  open: boolean;
  item: BusinessItem;
  existing?: BusinessSale;
  wallets: readonly Wallet[];
  onClose: () => void;
}

export function SaleForm({ open, item, existing, wallets, onClose }: SaleFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [serverError, setServerError] = useState<string>();
  const currency = existing?.currency ?? item.currency;

  const schema = z
    .object({
      buyerName: z
        .string()
        .trim()
        .min(1, 'business.validation.buyerRequired')
        .max(80, 'business.validation.buyerTooLong'),
      buyerContact: z.string().max(40, 'business.validation.contactTooLong'),
      salePrice: z
        .number('business.validation.saleRequired')
        .positive('business.validation.priceInvalid')
        .nullable(),
      soldAt: z.string().refine(isValidDateKey, 'business.validation.dateInvalid'),
      paymentStatus: z.enum(['paid', 'pending', 'partial']),
      paidAmount: z
        .number('business.validation.paidRequired')
        .nonnegative('business.validation.priceInvalid')
        .nullable(),
      walletId: z.string(),
      warrantyEndDate: z
        .string()
        .refine(
          (value) => value === '' || isValidDateKey(value),
          'business.validation.dateInvalid',
        ),
      note: z.string().max(500, 'business.validation.noteTooLong'),
    })
    .superRefine((values, context) => {
      const priceMinor = values.salePrice == null ? null : majorToMinor(values.salePrice, currency);
      if (priceMinor == null || !Number.isSafeInteger(priceMinor) || priceMinor <= 0) {
        context.addIssue({
          code: 'custom',
          path: ['salePrice'],
          message: 'business.validation.saleRequired',
        });
      }
      const paidMinor =
        values.paidAmount == null ? null : majorToMinor(values.paidAmount, currency);
      if (values.paymentStatus !== 'pending') {
        if (!values.walletId) {
          context.addIssue({
            code: 'custom',
            path: ['walletId'],
            message: 'business.validation.walletRequired',
          });
        }
        if (values.paymentStatus === 'partial') {
          if (paidMinor == null || !Number.isSafeInteger(paidMinor) || paidMinor <= 0) {
            context.addIssue({
              code: 'custom',
              path: ['paidAmount'],
              message: 'business.validation.paidRequired',
            });
          } else if (priceMinor != null && paidMinor >= priceMinor) {
            context.addIssue({
              code: 'custom',
              path: ['paidAmount'],
              message: 'business.validation.paidTooHigh',
            });
          }
        }
      }
      if (
        values.warrantyEndDate &&
        isValidDateKey(values.soldAt) &&
        values.warrantyEndDate < values.soldAt
      ) {
        context.addIssue({
          code: 'custom',
          path: ['warrantyEndDate'],
          message: 'business.validation.warrantyBeforeSale',
        });
      }
    });

  type SaleValues = z.infer<typeof schema>;

  const activeWallets = wallets.filter((wallet) => !wallet.deletedAt && !wallet.isArchived);
  const defaultWarranty = existing
    ? (existing.warrantyEndDate ?? '')
    : item.warrantyDays != null
      ? addDays(todayDate(), item.warrantyDays)
      : '';

  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<SaleValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      buyerName: existing?.buyerName ?? '',
      buyerContact: existing?.buyerContact ?? '',
      salePrice: minorToMajor(existing?.salePriceMinor ?? item.plannedSellPriceMinor, currency),
      soldAt: existing?.soldAt.slice(0, 10) ?? todayDate(),
      paymentStatus: existing?.paymentStatus ?? 'paid',
      paidAmount: existing ? minorToMajor(existing.paidAmountMinor, currency) : null,
      walletId: existing?.walletId ?? '',
      warrantyEndDate: defaultWarranty,
      note: existing?.note ?? '',
    },
  });

  const paymentStatus = useWatch({ control, name: 'paymentStatus' }) ?? 'paid';
  const salePrice = useWatch({ control, name: 'salePrice' });
  const paidAmount = useWatch({ control, name: 'paidAmount' });
  const soldAt = useWatch({ control, name: 'soldAt' }) ?? todayDate();
  const priceMinor = salePrice != null ? majorToMinor(salePrice, currency) : 0;
  const profitMinor = priceMinor > 0 ? priceMinor - item.buyPriceMinor : null;
  const remainingMinor =
    paymentStatus === 'pending'
      ? priceMinor
      : paymentStatus === 'partial' && paidAmount != null
        ? Math.max(0, priceMinor - majorToMinor(paidAmount, currency))
        : 0;

  useEffect(() => {
    if (paymentStatus === 'pending') return;
    if (!getValues('walletId') && activeWallets[0]) {
      setValue('walletId', activeWallets[0].id);
    }
  }, [paymentStatus, activeWallets, getValues, setValue]);

  const submit: SubmitHandler<SaleValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    const context = { baseCurrency: money.baseCurrency, rates: money.rates };
    const input: BusinessSaleInput = {
      buyerName: values.buyerName.trim(),
      buyerContact: values.buyerContact.trim(),
      salePriceMinor: majorToMinor(values.salePrice ?? 0, currency),
      soldAt: values.soldAt,
      paymentStatus: values.paymentStatus,
      paidAmountMinor:
        values.paymentStatus === 'partial'
          ? majorToMinor(values.paidAmount ?? 0, currency)
          : undefined,
      walletId: values.paymentStatus === 'pending' ? undefined : values.walletId,
      warrantyEndDate: values.warrantyEndDate || undefined,
      note: values.note.trim(),
    };
    try {
      if (existing) await updateBusinessSale(user.id, existing.id, input, context);
      else await createBusinessSale(user.id, item.id, input, context);
      toast.success(t(existing ? 'business.sales.updated' : 'business.sales.created'));
      onClose();
    } catch (caught) {
      const messageKey = getFinanceErrorMessage(caught);
      setServerError(t(messageKey));
      toast.error(t(messageKey));
    }
  };

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t(existing ? 'business.saleForm.editTitle' : 'business.saleForm.createTitle', {
        name: item.name,
      })}
      description={t('business.saleForm.description')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="business-sale-form" loading={isSubmitting}>
            {t('business.saleForm.save')}
          </Button>
        </>
      }
    >
      <form
        id="business-sale-form"
        className="space-y-5"
        onSubmit={(event) => void handleSubmit(submit)(event)}
        noValidate
      >
        {serverError && (
          <p
            role="alert"
            className="rounded-2xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {serverError}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t('business.saleForm.buyerName')}
            placeholder={t('business.saleForm.buyerPlaceholder')}
            error={errors.buyerName?.message ? t(errors.buyerName.message) : undefined}
            autoComplete="off"
            {...register('buyerName')}
          />
          <Input
            label={t('business.saleForm.buyerContact')}
            placeholder={t('business.saleForm.buyerContactPlaceholder')}
            error={errors.buyerContact?.message ? t(errors.buyerContact.message) : undefined}
            autoComplete="off"
            {...register('buyerContact')}
          />
          <Controller
            control={control}
            name="salePrice"
            render={({ field }) => (
              <CurrencyInput
                id="business-sale-price"
                label={t('business.saleForm.salePrice')}
                currency={currency}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
                {...definedProperties({
                  error: errors.salePrice?.message ? t(errors.salePrice.message) : undefined,
                })}
              />
            )}
          />
          <DatePicker
            label={t('business.saleForm.soldAt')}
            error={errors.soldAt?.message ? t(errors.soldAt.message) : undefined}
            {...register('soldAt')}
          />
          <Select
            label={t('business.saleForm.paymentStatus')}
            options={PAYMENT_STATUSES.map((status) => ({
              value: status,
              label: t(`business.paymentStatus.${status}`),
            }))}
            {...register('paymentStatus')}
          />
          {paymentStatus === 'partial' && (
            <Controller
              control={control}
              name="paidAmount"
              render={({ field }) => (
                <CurrencyInput
                  id="business-paid-amount"
                  label={t('business.saleForm.paidAmount')}
                  currency={currency}
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  {...definedProperties({
                    error: errors.paidAmount?.message ? t(errors.paidAmount.message) : undefined,
                  })}
                />
              )}
            />
          )}
          {paymentStatus !== 'pending' && (
            <Select
              label={t('business.saleForm.wallet')}
              options={activeWallets.map((wallet) => ({
                value: wallet.id,
                label: `${walletLabel(wallet, t)} · ${wallet.currency}`,
              }))}
              error={errors.walletId?.message ? t(errors.walletId.message) : undefined}
              {...register('walletId')}
            />
          )}
          <DatePicker
            label={t('business.saleForm.warrantyEnd')}
            hint={t('business.saleForm.warrantyHint')}
            min={soldAt}
            error={errors.warrantyEndDate?.message ? t(errors.warrantyEndDate.message) : undefined}
            {...register('warrantyEndDate')}
          />
        </div>

        {activeWallets.length === 0 && paymentStatus !== 'pending' && (
          <p className="flex items-start gap-2 rounded-xl bg-warning-50 p-3 text-xs text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('business.saleForm.noWalletHint')}
          </p>
        )}

        {profitMinor != null && (
          <div className="grid gap-2 rounded-2xl border border-line bg-surface-muted/50 p-4 text-sm sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-content-muted">{t('business.saleForm.profit')}</span>
              <span
                className={`font-bold tabular-nums ${
                  profitMinor >= 0
                    ? 'text-income-700 dark:text-income-300'
                    : 'text-expense-700 dark:text-expense-300'
                }`}
              >
                {money.format(profitMinor, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-content-muted">{t('business.saleForm.remaining')}</span>
              <span className="font-bold tabular-nums text-content">
                {money.format(remainingMinor, currency)}
              </span>
            </div>
            {paymentStatus !== 'paid' && remainingMinor > 0 && (
              <p className="sm:col-span-2 text-xs text-content-muted">
                {t('business.saleForm.receivableHint')}
              </p>
            )}
          </div>
        )}

        <Textarea
          label={t('business.saleForm.note')}
          placeholder={t('business.saleForm.notePlaceholder')}
          rows={3}
          {...register('note')}
        />
      </form>
    </PlanningEditor>
  );
}
