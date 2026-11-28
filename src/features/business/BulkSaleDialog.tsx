import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useMoney } from '@/hooks/useMoney';
import { createBusinessSale } from '@/lib/business-service';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { useAuthStore } from '@/store/authStore';
import type { BusinessItem, SalePaymentStatus, Wallet } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import { isValidDateKey, todayDate, walletLabel } from '@/features/planning-shared/planning-utils';

interface BulkSaleDialogProps {
  open: boolean;
  items: readonly BusinessItem[];
  wallets: readonly Wallet[];
  onClose: () => void;
}

export function BulkSaleDialog({ open, items, wallets, onClose }: BulkSaleDialogProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [buyerName, setBuyerName] = useState('');
  const [buyerContact, setBuyerContact] = useState('');
  const [soldAt, setSoldAt] = useState(todayDate());
  const [paymentStatus, setPaymentStatus] = useState<SalePaymentStatus>('paid');
  const [walletId, setWalletId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const activeWallets = wallets.filter((wallet) => !wallet.deletedAt && !wallet.isArchived);
  const resolvedWalletId = walletId || activeWallets[0]?.id || '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    if (buyerName.trim() === '') {
      setError(t('business.validation.buyerRequired'));
      return;
    }
    if (!isValidDateKey(soldAt)) {
      setError(t('business.validation.dateInvalid'));
      return;
    }
    if (paymentStatus !== 'pending' && !resolvedWalletId) {
      setError(t('business.validation.walletRequired'));
      return;
    }
    setSaving(true);
    setError(undefined);
    const context = { baseCurrency: money.baseCurrency, rates: money.rates };
    let created = 0;
    let failed = 0;
    let firstError: string | undefined;
    for (const item of items) {
      try {
        await createBusinessSale(
          user.id,
          item.id,
          {
            buyerName: buyerName.trim(),
            buyerContact: buyerContact.trim(),
            salePriceMinor: item.plannedSellPriceMinor,
            soldAt,
            paymentStatus,
            ...(paymentStatus === 'pending' ? {} : { walletId: resolvedWalletId }),
            note: note.trim(),
          },
          context,
        );
        created += 1;
      } catch (caught) {
        failed += 1;
        firstError ??= getFinanceErrorMessage(caught);
      }
    }
    setSaving(false);
    if (created > 0) toast.success(t('business.bulk.soldCount', { count: created }));
    if (failed > 0 && firstError) toast.error(t(firstError));
    if (failed === 0) onClose();
  };

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t('business.bulk.title')}
      description={t('business.bulk.description', { count: items.length })}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form="business-bulk-form"
            loading={saving}
            leftIcon={<ShoppingCart className="h-4 w-4" aria-hidden="true" />}
          >
            {t('business.bulk.confirm', { count: items.length })}
          </Button>
        </>
      }
    >
      <form
        id="business-bulk-form"
        className="space-y-3"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {error}
          </p>
        )}
        <ul className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface-muted/40 p-3 text-sm text-content">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{item.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-content-muted">
                {money.format(item.plannedSellPriceMinor, item.currency)}
              </span>
            </li>
          ))}
        </ul>
        <Input
          label={t('business.saleForm.buyerName')}
          value={buyerName}
          onChange={(event) => setBuyerName(event.currentTarget.value)}
          autoComplete="off"
        />
        <Input
          label={t('business.saleForm.buyerContact')}
          value={buyerContact}
          onChange={(event) => setBuyerContact(event.currentTarget.value)}
          autoComplete="off"
        />
        <DatePicker
          label={t('business.saleForm.soldAt')}
          value={soldAt}
          onChange={(event) => setSoldAt(event.currentTarget.value)}
        />
        <Select
          label={t('business.saleForm.paymentStatus')}
          value={paymentStatus}
          onChange={(event) => setPaymentStatus(event.currentTarget.value as SalePaymentStatus)}
          options={[
            { value: 'paid', label: t('business.paymentStatus.paid') },
            { value: 'pending', label: t('business.paymentStatus.pending') },
          ]}
        />
        {paymentStatus !== 'pending' && (
          <Select
            label={t('business.saleForm.wallet')}
            value={resolvedWalletId}
            onChange={(event) => setWalletId(event.currentTarget.value)}
            options={activeWallets.map((wallet) => ({
              value: wallet.id,
              label: `${walletLabel(wallet, t)} · ${wallet.currency}`,
            }))}
          />
        )}
        <Input
          label={t('business.bulk.note')}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
          autoComplete="off"
        />
      </form>
    </PlanningEditor>
  );
}
