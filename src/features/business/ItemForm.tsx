import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Controller, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  TrendingUp,
  Wand2,
} from 'lucide-react';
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
import { generatePassword } from '@/lib/password-generator';
import { VAULT_PIN_MIN_LENGTH } from '@/lib/vault-crypto';
import {
  createEmptyCredentialPayload,
  createVault,
  getVaultMeta,
  loadCredential,
  normalizeCredentialPayload,
  saveCredentialWithKey,
  unlockVault,
} from '@/lib/vault-service';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import type {
  BusinessItem,
  BusinessItemStatus,
  CredentialPayload,
  VaultMeta,
  Wallet,
} from '@/types';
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
import { CredentialEditor } from './CredentialEditor';

const CLIPBOARD_CLEAR_MS = 30_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const itemSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'business.validation.nameRequired')
      .max(80, 'business.validation.nameTooLong'),
    platform: z.string().trim().max(40, 'business.validation.platformTooLong'),
    supplier: z.string().max(60, 'business.validation.supplierTooLong'),
    buyPrice: z
      .number('business.validation.buyRequired')
      .nonnegative('business.validation.priceInvalid')
      .nullable(),
    walletId: z.string().min(1, 'business.validation.walletRequired'),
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
  wallets: readonly Wallet[];
  walletBalances: ReadonlyMap<string, number>;
  defaultWalletId: string;
}

function mergeCredentialPayload(
  stored: CredentialPayload | null,
  draft: CredentialPayload,
): CredentialPayload {
  if (!stored) return draft;
  return {
    ...stored,
    email: draft.email.trim() !== '' ? draft.email : stored.email,
    password: draft.password.trim() !== '' ? draft.password : stored.password,
  };
}

export function ItemForm({
  open,
  existing,
  hasSale = false,
  platformSuggestions,
  onClose,
  onSaved,
  wallets,
  walletBalances,
  defaultWalletId,
}: ItemFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const reduceMotion = useReducedMotion();
  const vaultKey = useVaultStore((state) => state.key);
  const unlockStore = useVaultStore((state) => state.unlock);
  const [serverError, setServerError] = useState<string>();
  const [vaultMeta, setVaultMeta] = useState<VaultMeta>();
  const [credentialDraft, setCredentialDraft] = useState<CredentialPayload>(
    createEmptyCredentialPayload,
  );
  const [loadedCredentialItemId, setLoadedCredentialItemId] = useState<string>();
  const [credentialError, setCredentialError] = useState<{
    itemId: string;
    messageKey: string;
  }>();
  const [emailError, setEmailError] = useState<string>();
  const [copiedField, setCopiedField] = useState<'email' | 'password'>();
  const [extraOpen, setExtraOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [unlockError, setUnlockError] = useState<string>();
  const [unlocking, setUnlocking] = useState(false);
  const [setupPin, setSetupPin] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupError, setSetupError] = useState<string>();
  const [setupBusy, setSetupBusy] = useState(false);
  const [pendingSave, setPendingSave] = useState<{
    values: ItemValues;
    payload: CredentialPayload;
  }>();
  const [vaultPrompt, setVaultPrompt] = useState(false);
  const [saving, setSaving] = useState(false);
  const vaultSectionRef = useRef<HTMLElement>(null);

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
      walletId: existing?.buyWalletId ?? defaultWalletId,
      buyDate: existing?.buyDate ?? todayDate(),
      status: existing?.status ?? 'in_stock',
      expiryDate: existing?.expiryDate ?? '',
      warrantyDays: existing?.warrantyDays != null ? String(existing.warrantyDays) : '',
      notes: existing?.notes ?? '',
    },
  });

  const currency = useWatch({ control, name: 'currency' }) ?? money.baseCurrency;
  const buyMajor = useWatch({ control, name: 'buyPrice' });
  const selectedWalletId = useWatch({ control, name: 'walletId' }) ?? '';
  const selectedWallet = wallets.find((wallet) => wallet.id === selectedWalletId);
  const selectedBalance = selectedWallet ? (walletBalances.get(selectedWallet.id) ?? 0) : 0;
  const purchaseInWalletCurrency =
    buyMajor == null || !selectedWallet
      ? null
      : convertMoney(majorToMinor(buyMajor, currency), currency, selectedWallet.currency, {
          rates: money.rates,
          rateBaseCurrency: money.baseCurrency,
        });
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
    if (!open || !user) return;
    let active = true;
    getVaultMeta(user.id)
      .then((meta) => {
        if (active) setVaultMeta(meta);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, user, vaultKey]);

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

  const updateCredential = (patch: Partial<CredentialPayload>) => {
    setCredentialDraft((current) => ({ ...current, ...patch }));
  };

  const copyValue = async (field: 'email' | 'password') => {
    const value = field === 'email' ? credentialDraft.email : credentialDraft.password;
    if (value === '') return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(
        () => setCopiedField((current) => (current === field ? undefined : current)),
        2_000,
      );
      toast.success(t('business.credentials.copied'));
      window.setTimeout(() => {
        void navigator.clipboard.writeText('').catch(() => undefined);
      }, CLIPBOARD_CLEAR_MS);
    } catch {
      toast.error(t('business.credentials.copyFailed'));
    }
  };

  const persist = async (
    values: ItemValues,
    key: CryptoKey | null,
    payload: CredentialPayload,
  ): Promise<boolean> => {
    if (!user) return false;
    setSaving(true);
    const input: BusinessItemInput = {
      name: values.name.trim(),
      walletId: values.walletId,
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
        ? await updateBusinessItem(user.id, existing.id, input, {
            baseCurrency: money.baseCurrency,
            rates: money.rates,
          })
        : await createBusinessItem(user.id, input, {
            baseCurrency: money.baseCurrency,
            rates: money.rates,
          });
      await saveCredentialWithKey(user.id, saved.id, payload, key);
      toast.success(t(existing ? 'business.items.updated' : 'business.items.created'));
      onSaved?.(saved);
      onClose();
      return true;
    } catch (caught) {
      const messageKey = getFinanceErrorMessage(caught);
      setServerError(t(messageKey));
      toast.error(t(messageKey));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const finishPendingSave = async (key: CryptoKey, pending: NonNullable<typeof pendingSave>) => {
    if (!user) return;
    let payload = pending.payload;
    if (existingId) {
      try {
        const stored = await loadCredential(user.id, existingId, key);
        payload = mergeCredentialPayload(stored, pending.payload);
      } catch {
        payload = pending.payload;
      }
    }
    const saved = await persist(pending.values, key, payload);
    if (saved) {
      setPendingSave(undefined);
      setVaultPrompt(false);
    }
  };

  const promptForVault = (pending: NonNullable<typeof pendingSave>) => {
    setPendingSave(pending);
    setVaultPrompt(true);
    window.requestAnimationFrame(() => {
      vaultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleUnlock = async () => {
    if (!user) return;
    setUnlockError(undefined);
    setUnlocking(true);
    try {
      const key = await unlockVault(user.id, pin);
      unlockStore(key);
      setPin('');
      toast.success(t('business.vault.unlockedToast'));
      setVaultMeta(await getVaultMeta(user.id));
      if (pendingSave) await finishPendingSave(key, pendingSave);
    } catch (caught) {
      setUnlockError(t(getFinanceErrorMessage(caught)));
    } finally {
      setUnlocking(false);
    }
  };

  const handleSetup = async () => {
    if (!user) return;
    setSetupError(undefined);
    if (setupPin.length < VAULT_PIN_MIN_LENGTH) {
      setSetupError(t('business.vault.pinTooShort', { count: VAULT_PIN_MIN_LENGTH }));
      return;
    }
    if (setupPin !== setupConfirm) {
      setSetupError(t('business.vault.pinMismatch'));
      return;
    }
    setSetupBusy(true);
    try {
      const key = await createVault(user.id, setupPin);
      unlockStore(key);
      setSetupPin('');
      setSetupConfirm('');
      setVaultMeta(await getVaultMeta(user.id));
      toast.success(t('business.vault.setupDone'));
      if (pendingSave) await finishPendingSave(key, pendingSave);
    } catch (caught) {
      setSetupError(t(getFinanceErrorMessage(caught)));
    } finally {
      setSetupBusy(false);
    }
  };

  const submit: SubmitHandler<ItemValues> = async (values) => {
    if (!user) return;
    // Editing with a locked or failed credential load must not persist an empty
    // payload over the stored secret (Enter can submit even when Save is blocked).
    if (credentialLoading || activeCredentialError) return;
    setServerError(undefined);
    if (credentialDraft.email.trim() !== '' && !EMAIL_PATTERN.test(credentialDraft.email.trim())) {
      setEmailError(t('business.form.emailInvalid'));
      return;
    }
    const payload = credentialDraft;
    if (normalizeCredentialPayload(payload) && !vaultKey) {
      promptForVault({ values, payload });
      return;
    }
    await persist(values, vaultKey, payload);
  };

  const platformListId = 'business-platform-suggestions';
  const busy = saving || isSubmitting;

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t(existing ? 'business.form.editTitle' : 'business.form.createTitle')}
      description={t('business.form.description')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form="business-item-form"
            loading={busy}
            disabled={credentialLoading}
          >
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
        {(serverError || vaultPrompt) && (
          <p
            role={serverError ? 'alert' : 'status'}
            className={
              serverError
                ? 'rounded-2xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300'
                : 'rounded-2xl border border-warning-200 bg-warning-50/70 p-3 text-sm text-warning-800 dark:border-warning-500/25 dark:bg-warning-500/10 dark:text-warning-200'
            }
          >
            {serverError ??
              t(vaultMeta ? 'business.form.unlockToSave' : 'business.form.setupToSave')}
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
          <Input
            id="business-account-email"
            type="email"
            inputMode="email"
            label={t('business.form.accountEmail')}
            placeholder={t('business.form.accountEmailPlaceholder')}
            value={credentialDraft.email}
            onChange={(event) => {
              updateCredential({ email: event.currentTarget.value });
              setEmailError(undefined);
            }}
            autoComplete="off"
            spellCheck={false}
            disabled={credentialLoading || saving}
            error={emailError}
            endAdornment={
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('business.form.copyEmail')}
                title={t('business.form.copyEmail')}
                disabled={credentialDraft.email === ''}
                onClick={() => void copyValue('email')}
              >
                {copiedField === 'email' ? (
                  <ClipboardCheck className="h-4 w-4 text-income-700" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            }
          />
          <div className="flex flex-col gap-1.5">
            <PasswordInput
              id="business-account-password"
              label={t('business.form.accountPassword')}
              placeholder={t('business.form.accountPasswordPlaceholder')}
              value={credentialDraft.password}
              onChange={(event) => updateCredential({ password: event.currentTarget.value })}
              autoComplete="new-password"
              spellCheck={false}
              disabled={credentialLoading || saving}
            />
            <div className="flex flex-wrap gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Wand2 className="h-3.5 w-3.5" aria-hidden="true" />}
                disabled={credentialLoading || saving}
                onClick={() => updateCredential({ password: generatePassword() })}
              >
                {t('business.form.generatePassword')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={
                  copiedField === 'password' ? (
                    <ClipboardCheck className="h-3.5 w-3.5 text-income-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )
                }
                aria-label={t('business.form.copyPassword')}
                disabled={credentialDraft.password === ''}
                onClick={() => void copyValue('password')}
              >
                {t('business.credentials.copy')}
              </Button>
            </div>
          </div>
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
          <Select
            label={t('business.form.paidFromWallet')}
            options={wallets
              .filter((wallet) => !wallet.deletedAt && !wallet.isArchived)
              .map((wallet) => ({
                value: wallet.id,
                label: `${walletLabel(wallet, t)} · ${wallet.currency}`,
              }))}
            error={errors.walletId?.message ? t(errors.walletId.message) : undefined}
            {...register('walletId')}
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

        {selectedWallet &&
          purchaseInWalletCurrency != null &&
          purchaseInWalletCurrency > selectedBalance && (
            <p
              role="status"
              className="rounded-xl bg-warning-50 p-3 text-xs text-warning-800 dark:bg-warning-500/10 dark:text-warning-200"
            >
              {t('business.form.insufficientWallet', {
                wallet: walletLabel(selectedWallet, t),
                balance: money.format(selectedBalance, selectedWallet.currency),
              })}
            </p>
          )}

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

        <section
          ref={vaultSectionRef}
          className="space-y-3 rounded-2xl border border-line p-4"
          aria-label={t('business.credentials.title')}
        >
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
            <>
              {pendingSave && (
                <p
                  role="status"
                  className="rounded-xl bg-warning-50/70 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200"
                >
                  {t(vaultMeta ? 'business.form.unlockToSave' : 'business.form.setupToSave')}
                </p>
              )}
              {vaultMeta ? (
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <PasswordInput
                    id="business-vault-pin"
                    label={t('business.vault.pin')}
                    value={pin}
                    onChange={(event) => setPin(event.currentTarget.value)}
                    autoComplete="current-password"
                    {...definedProperties({
                      error: unlockError,
                    })}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    loading={unlocking}
                    leftIcon={<LockKeyhole className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void handleUnlock()}
                  >
                    {t('business.vault.unlock')}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <PasswordInput
                      id="business-vault-pin-setup"
                      label={t('business.vault.pin')}
                      value={setupPin}
                      onChange={(event) => setSetupPin(event.currentTarget.value)}
                      autoComplete="new-password"
                      hint={t('business.vault.pinHint', { count: VAULT_PIN_MIN_LENGTH })}
                    />
                    <PasswordInput
                      id="business-vault-pin-confirm"
                      label={t('business.vault.pinConfirm')}
                      value={setupConfirm}
                      onChange={(event) => setSetupConfirm(event.currentTarget.value)}
                      autoComplete="new-password"
                    />
                  </div>
                  {setupError && (
                    <p role="alert" className="text-sm text-expense-700 dark:text-expense-300">
                      {setupError}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      loading={setupBusy}
                      leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => void handleSetup()}
                    >
                      {t('business.vault.create')}
                    </Button>
                    <span className="text-xs text-content-muted">
                      {t('business.vault.setupHint')}
                    </span>
                  </div>
                </div>
              )}
            </>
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

        <section className="overflow-hidden rounded-2xl border border-line">
          <button
            type="button"
            aria-expanded={extraOpen}
            onClick={() => setExtraOpen((current) => !current)}
            className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500"
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-content">
                {t('business.form.extraTitle')}
              </span>
              <span className="block truncate text-xs text-content-muted">
                {t('business.form.extraHint')}
              </span>
            </span>
            {extraOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </button>
          <AnimatePresence initial={false}>
            {extraOpen && (
              <motion.div
                key="business-extra"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="grid gap-3 border-t border-line-subtle p-4 pt-3 sm:grid-cols-2">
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
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {hasSale && <p className="text-xs text-content-muted">{t('business.form.soldHint')}</p>}
      </form>
    </PlanningEditor>
  );
}
