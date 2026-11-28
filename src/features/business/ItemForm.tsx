import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { LockKeyhole, ShieldCheck, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useMoney } from '@/hooks/useMoney';
import {
  createBusinessItem,
  updateBusinessItem,
  type BusinessItemInput,
} from '@/lib/business-service';
import { convertMoney, isSupportedCurrency } from '@/lib/currency';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import {
  createEmptyCredentialPayload,
  loadCredential,
  saveCredential,
  unlockVault,
} from '@/lib/vault-service';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import type { BusinessItem, BusinessItemStatus, CredentialPayload } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  definedProperties,
  isValidDateKey,
  majorToMinor,
  minorToMajor,
  supportedCurrencyOptions,
  todayDate,
} from '@/features/planning-shared/planning-utils';
import { CredentialEditor } from './CredentialEditor';

const itemSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'business.validation.nameRequired')
      .max(80, 'business.validation.nameTooLong'),
    platform: z
      .string()
      .trim()
      .min(1, 'business.validation.platformRequired')
      .max(40, 'business.validation.platformTooLong'),
    supplier: z.string().max(60, 'business.validation.supplierTooLong'),
    buyPrice: z
      .number('business.validation.buyRequired')
      .nonnegative('business.validation.priceInvalid')
      .nullable(),
    plannedSellPrice: z
      .number('business.validation.sellRequired')
      .nonnegative('business.validation.priceInvalid')
      .nullable(),
    currency: z
      .string()
      .refine(
        (value): boolean => isSupportedCurrency(value),
        'business.validation.currencyRequired',
      ),
    buyDate: z.string().refine(isValidDateKey, 'business.validation.dateInvalid'),
    status: z.enum(['in_stock', 'reserved', 'sold', 'expired', 'refunded']),
    expiryDate: z
      .string()
      .refine((value) => value === '' || isValidDateKey(value), 'business.validation.dateInvalid'),
    warrantyDays: z
      .string()
      .refine(
        (value) => value === '' || /^\d{1,4}$/.test(value),
        'business.validation.warrantyInvalid',
      )
      .refine(
        (value) => value === '' || Number(value) <= 3650,
        'business.validation.warrantyInvalid',
      ),
    notes: z.string().max(500, 'business.validation.noteTooLong'),
  })
  .superRefine((values, context) => {
    if (values.buyPrice == null) {
      context.addIssue({
        code: 'custom',
        path: ['buyPrice'],
        message: 'business.validation.buyRequired',
      });
    } else if (!Number.isSafeInteger(majorToMinor(values.buyPrice, values.currency))) {
      context.addIssue({
        code: 'custom',
        path: ['buyPrice'],
        message: 'business.validation.priceTooSmall',
      });
    }
    if (values.plannedSellPrice == null) {
      context.addIssue({
        code: 'custom',
        path: ['plannedSellPrice'],
        message: 'business.validation.sellRequired',
      });
    } else if (!Number.isSafeInteger(majorToMinor(values.plannedSellPrice, values.currency))) {
      context.addIssue({
        code: 'custom',
        path: ['plannedSellPrice'],
        message: 'business.validation.priceTooSmall',
      });
    }
    if (values.expiryDate && values.expiryDate < values.buyDate) {
      context.addIssue({
        code: 'custom',
        path: ['expiryDate'],
        message: 'business.validation.expiryBeforeBuy',
      });
    }
  });

type ItemValues = z.infer<typeof itemSchema>;

interface ItemFormProps {
  open: boolean;
  existing?: BusinessItem;
  hasSale?: boolean;
  platformSuggestions: readonly string[];
  onClose: () => void;
  onSaved?: (item: BusinessItem) => void;
}

export function ItemForm({
  open,
  existing,
  hasSale = false,
  platformSuggestions,
  onClose,
  onSaved,
}: ItemFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const vaultKey = useVaultStore((state) => state.key);
  const unlockStore = useVaultStore((state) => state.unlock);
  const [serverError, setServerError] = useState<string>();
  const [credentialDraft, setCredentialDraft] = useState<CredentialPayload>(
    createEmptyCredentialPayload,
  );
  const [loadedCredentialItemId, setLoadedCredentialItemId] = useState<string>();
  const [credentialError, setCredentialError] = useState<{
    itemId: string;
    messageKey: string;
  }>();
  const [pin, setPin] = useState('');
  const [unlockError, setUnlockError] = useState<string>();
  const [unlocking, setUnlocking] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<ItemValues>({
    resolver: zodResolver(itemSchema),
    defaultValues: {
      name: existing?.name ?? '',
      platform: existing?.platform ?? '',
      supplier: existing?.supplier ?? '',
      ...(existing
        ? {
            buyPrice: minorToMajor(existing.buyPriceMinor, existing.currency),
            plannedSellPrice: minorToMajor(existing.plannedSellPriceMinor, existing.currency),
          }
        : { buyPrice: null, plannedSellPrice: null }),
      currency: existing?.currency ?? money.baseCurrency,
      buyDate: existing?.buyDate ?? todayDate(),
      status: existing?.status ?? 'in_stock',
      expiryDate: existing?.expiryDate ?? '',
      warrantyDays: existing?.warrantyDays != null ? String(existing.warrantyDays) : '',
      notes: existing?.notes ?? '',
    },
  });

  const currency = useWatch({ control, name: 'currency' }) ?? money.baseCurrency;
  const buyMajor = useWatch({ control, name: 'buyPrice' });
  const sellMajor = useWatch({ control, name: 'plannedSellPrice' });
  const profitMinor =
    buyMajor != null && sellMajor != null
      ? majorToMinor(sellMajor, currency) - majorToMinor(buyMajor, currency)
      : null;

  const statusOptions: BusinessItemStatus[] = hasSale
    ? ['sold', 'refunded']
    : ['in_stock', 'reserved', 'expired'];

  const existingId = existing?.id;
  const activeCredentialError =
    credentialError && credentialError.itemId === existingId ? credentialError : undefined;
  const credentialsReady = existingId ? loadedCredentialItemId === existingId : true;
  const credentialLoading =
    Boolean(existingId && vaultKey) && !credentialsReady && !activeCredentialError;

  useEffect(() => {
    if (!existingId || !vaultKey || !user) return;
    let active = true;
    loadCredential(user.id, existingId, vaultKey)
      .then((payload) => {
        if (!active) return;
        setCredentialDraft(payload ?? createEmptyCredentialPayload());
        setLoadedCredentialItemId(existingId);
        setCredentialError(undefined);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setCredentialError({
          itemId: existingId,
          messageKey: getFinanceErrorMessage(caught),
        });
      });
    return () => {
      active = false;
    };
  }, [existingId, vaultKey, user, t]);

  const currencyRegistration = register('currency', {
    onChange: (event: ChangeEvent<HTMLSelectElement>) => {
      const next = event.currentTarget.value;
      const previous = getValues('currency');
      if (!isSupportedCurrency(next) || previous === next) return;
      const convertField = (field: 'buyPrice' | 'plannedSellPrice') => {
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
      convertField('buyPrice');
      convertField('plannedSellPrice');
    },
  });

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setUnlockError(undefined);
    setUnlocking(true);
    try {
      const key = await unlockVault(user.id, pin);
      unlockStore(key);
      setPin('');
      toast.success(t('business.vault.unlockedToast'));
    } catch (caught) {
      setUnlockError(t(getFinanceErrorMessage(caught)));
    } finally {
      setUnlocking(false);
    }
  };

  const submit: SubmitHandler<ItemValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    const input: BusinessItemInput = {
      name: values.name.trim(),
      platform: values.platform.trim(),
      supplier: values.supplier.trim(),
      buyPriceMinor: majorToMinor(values.buyPrice ?? 0, values.currency),
      plannedSellPriceMinor: majorToMinor(values.plannedSellPrice ?? 0, values.currency),
      currency: values.currency,
      buyDate: values.buyDate,
      status: values.status,
      notes: values.notes.trim(),
      expiryDate: values.expiryDate || undefined,
      warrantyDays: values.warrantyDays === '' ? undefined : Number(values.warrantyDays),
    };
    try {
      const saved = existing
        ? await updateBusinessItem(user.id, existing.id, input)
        : await createBusinessItem(user.id, input);
      if (vaultKey && credentialsReady && !credentialLoading) {
        await saveCredential(user.id, saved.id, credentialDraft, vaultKey);
      }
      toast.success(t(existing ? 'business.items.updated' : 'business.items.created'));
      onSaved?.(saved);
      onClose();
    } catch (caught) {
      const messageKey = getFinanceErrorMessage(caught);
      setServerError(t(messageKey));
      toast.error(t(messageKey));
    }
  };

  const platformListId = 'business-platform-suggestions';

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t(existing ? 'business.form.editTitle' : 'business.form.createTitle')}
      description={t('business.form.description')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="business-item-form" loading={isSubmitting}>
            {t('business.form.save')}
          </Button>
        </>
      }
    >
      <form
        id="business-item-form"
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
            label={t('business.form.name')}
            placeholder={t('business.form.namePlaceholder')}
            error={errors.name?.message ? t(errors.name.message) : undefined}
            autoComplete="off"
            {...register('name')}
          />
          <div>
            <Input
              label={t('business.form.platform')}
              placeholder={t('business.form.platformPlaceholder')}
              list={platformListId}
              error={errors.platform?.message ? t(errors.platform.message) : undefined}
              autoComplete="off"
              {...register('platform')}
            />
            <datalist id={platformListId}>
              {platformSuggestions.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </div>
          <Input
            label={t('business.form.supplier')}
            placeholder={t('business.form.supplierPlaceholder')}
            error={errors.supplier?.message ? t(errors.supplier.message) : undefined}
            autoComplete="off"
            {...register('supplier')}
          />
          <Select
            label={t('business.form.status')}
            options={statusOptions.map((option) => ({
              value: option,
              label: t(`business.status.${option}`),
            }))}
            {...(hasSale ? { hint: t('business.form.statusHint') } : {})}
            {...register('status')}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Controller
            control={control}
            name="buyPrice"
            render={({ field }) => (
              <CurrencyInput
                id="business-buy-price"
                label={t('business.form.buyPrice')}
                hint={t('business.form.buyPriceHint')}
                currency={currency}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
                {...definedProperties({
                  error: errors.buyPrice?.message ? t(errors.buyPrice.message) : undefined,
                })}
              />
            )}
          />
          <Controller
            control={control}
            name="plannedSellPrice"
            render={({ field }) => (
              <CurrencyInput
                id="business-planned-price"
                label={t('business.form.plannedPrice')}
                hint={t('business.form.plannedPriceHint')}
                currency={currency}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
                {...definedProperties({
                  error: errors.plannedSellPrice?.message
                    ? t(errors.plannedSellPrice.message)
                    : undefined,
                })}
              />
            )}
          />
          <Select
            label={t('business.form.currency')}
            options={supportedCurrencyOptions().map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            {...currencyRegistration}
          />
          <DatePicker
            label={t('business.form.buyDate')}
            error={errors.buyDate?.message ? t(errors.buyDate.message) : undefined}
            {...register('buyDate')}
          />
          <DatePicker
            label={t('business.form.expiryDate')}
            hint={t('business.form.expiryHint')}
            error={errors.expiryDate?.message ? t(errors.expiryDate.message) : undefined}
            {...register('expiryDate')}
          />
          <Input
            label={t('business.form.warrantyDays')}
            hint={t('business.form.warrantyHint')}
            inputMode="numeric"
            error={errors.warrantyDays?.message ? t(errors.warrantyDays.message) : undefined}
            {...register('warrantyDays')}
          />
        </div>

        <Textarea
          label={t('business.form.notes')}
          placeholder={t('business.form.notesPlaceholder')}
          error={errors.notes?.message ? t(errors.notes.message) : undefined}
          rows={3}
          {...register('notes')}
        />

        {profitMinor != null && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-muted/50 px-4 py-3">
            <span className="flex items-center gap-2 text-sm text-content-muted">
              <TrendingUp
                className="h-4 w-4 text-brand-600 dark:text-brand-300"
                aria-hidden="true"
              />
              {t('business.form.plannedProfit')}
            </span>
            <span
              className={`text-sm font-bold tabular-nums ${
                profitMinor >= 0
                  ? 'text-income-700 dark:text-income-300'
                  : 'text-expense-700 dark:text-expense-300'
              }`}
            >
              {money.format(profitMinor, currency)}
            </span>
          </div>
        )}

        <section className="space-y-3 rounded-2xl border border-line p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold text-content">{t('business.credentials.title')}</p>
              <p className="text-xs leading-5 text-content-muted">
                {t('business.credentials.sectionHint')}
              </p>
            </div>
            <Badge variant={vaultKey ? 'success' : 'warning'} size="sm">
              {vaultKey ? (
                <span className="flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  {t('business.vault.openBadge')}
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <LockKeyhole className="h-3 w-3" aria-hidden="true" />
                  {t('business.vault.lockedBadge')}
                </span>
              )}
            </Badge>
          </div>

          {!vaultKey ? (
            <form
              className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
              onSubmit={(event) => void handleUnlock(event)}
            >
              <PasswordInput
                label={t('business.vault.pin')}
                value={pin}
                onChange={(event) => setPin(event.currentTarget.value)}
                autoComplete="current-password"
                {...definedProperties({
                  error: unlockError,
                })}
              />
              <Button
                type="submit"
                variant="secondary"
                loading={unlocking}
                leftIcon={<LockKeyhole className="h-4 w-4" aria-hidden="true" />}
              >
                {t('business.vault.unlock')}
              </Button>
            </form>
          ) : credentialLoading ? (
            <p className="text-sm text-content-muted">{t('common.loading')}</p>
          ) : activeCredentialError ? (
            <p role="alert" className="text-sm text-expense-700 dark:text-expense-300">
              {t(activeCredentialError.messageKey)}
            </p>
          ) : (
            <CredentialEditor value={credentialDraft} onChange={setCredentialDraft} />
          )}
        </section>

        {hasSale && <p className="text-xs text-content-muted">{t('business.form.soldHint')}</p>}
      </form>
    </PlanningEditor>
  );
}
