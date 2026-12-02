import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  HandCoins,
  Pencil,
  Plus,
  ReceiptText,
  ShieldCheck,
  Trash2,
  WalletCards,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Money } from '@/components/ui/Money';
import { Select } from '@/components/ui/Select';
import { useMoney } from '@/hooks/useMoney';
import {
  getAdjustmentsTotalMinor,
  getSaleCollectedMinor,
  getSaleDisplayPaymentStatus,
  getSaleOutstandingMinor,
  getSaleProfitMinor,
  getWarrantyAlert,
} from '@/lib/business-calculations';
import { addBusinessAdjustment, deleteBusinessAdjustment } from '@/lib/business-service';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { majorToMinor, todayDate, walletLabel } from '@/features/planning-shared/planning-utils';
import { useAuthStore } from '@/store/authStore';
import type {
  BusinessAdjustment,
  BusinessAdjustmentKind,
  BusinessItem,
  BusinessSale,
  RefundDisposition,
  Wallet,
} from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';

interface SaleDetailProps {
  open: boolean;
  sale: BusinessSale;
  item: BusinessItem;
  adjustments: readonly BusinessAdjustment[];
  wallets: readonly Wallet[];
  debtPaidMinor: number;
  today: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenDebts: () => void;
}

export function SaleDetail({
  open,
  sale,
  item,
  adjustments,
  wallets,
  debtPaidMinor,
  today,
  onClose,
  onEdit,
  onDelete,
  onOpenDebts,
}: SaleDetailProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const user = useAuthStore((state) => state.user);
  const [adjusting, setAdjusting] = useState(false);
  const [kind, setKind] = useState<BusinessAdjustmentKind>('refund');
  const [refundDisposition, setRefundDisposition] = useState<RefundDisposition>('loss');
  const [amount, setAmount] = useState<number | null>(null);
  const [occurredAt, setOccurredAt] = useState(todayDate());
  const [note, setNote] = useState('');
  const [adjustError, setAdjustError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BusinessAdjustment>();
  const [deleting, setDeleting] = useState(false);

  const activeAdjustments = adjustments
    .filter((adjustment) => !adjustment.deletedAt)
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
  const paidMinor = getSaleCollectedMinor(sale, debtPaidMinor);
  const outstandingMinor = getSaleOutstandingMinor(sale, debtPaidMinor);
  const profitMinor = getSaleProfitMinor(sale, activeAdjustments);
  const refundsMinor = getAdjustmentsTotalMinor(activeAdjustments, 'refund');
  const replacementsMinor = getAdjustmentsTotalMinor(activeAdjustments, 'replacement');
  const paymentStatus = getSaleDisplayPaymentStatus(sale, debtPaidMinor);
  const warrantyAlert = getWarrantyAlert(sale, today);
  const wallet = wallets.find((entry) => entry.id === sale.walletId);
  const progress =
    sale.salePriceMinor > 0
      ? Math.min(100, Math.round((paidMinor / sale.salePriceMinor) * 100))
      : 0;

  const openAdjustment = () => {
    setKind('refund');
    setRefundDisposition('loss');
    setAmount(null);
    setOccurredAt(todayDate());
    setNote('');
    setAdjustError(undefined);
    setAdjusting(true);
  };

  const submitAdjustment = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    const amountMinor = amount == null ? 0 : majorToMinor(amount, sale.currency);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      setAdjustError(t('business.validation.priceInvalid'));
      return;
    }
    setSaving(true);
    setAdjustError(undefined);
    try {
      await addBusinessAdjustment(
        user.id,
        sale.id,
        {
          kind,
          amountMinor,
          occurredAt,
          note: note.trim(),
          walletId: sale.walletId ?? item.buyWalletId,
          refundDisposition,
        },
        { baseCurrency: money.baseCurrency, rates: money.rates },
      );
      toast.success(t('business.adjustments.created'));
      setAdjusting(false);
    } catch (caught) {
      setAdjustError(t(getFinanceErrorMessage(caught)));
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteAdjustment = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteBusinessAdjustment(user.id, deleteTarget.id);
      toast.success(t('business.adjustments.deleted'));
      setDeleteTarget(undefined);
    } catch (caught) {
      toast.error(t(getFinanceErrorMessage(caught)));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PlanningEditor
        open={open}
        onClose={onClose}
        title={t('business.saleDetail.title')}
        description={t('business.saleDetail.description', { name: item.name })}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              {t('common.close')}
            </Button>
            <Button
              variant="ghost"
              leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
              onClick={onDelete}
            >
              {t('common.delete')}
            </Button>
            <Button
              variant="secondary"
              leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
              onClick={onEdit}
            >
              {t('business.sales.edit')}
            </Button>
            <Button
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={openAdjustment}
            >
              {t('business.adjustments.add')}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">
                {item.platform} · {t('business.saleDetail.buyer')}
              </p>
              <h3 className="mt-1 truncate text-lg font-bold text-content">{sale.buyerName}</h3>
              <p className="mt-0.5 text-sm text-content-muted">
                {sale.buyerContact || t('business.saleDetail.noContact')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  paymentStatus === 'paid'
                    ? 'success'
                    : paymentStatus === 'partial'
                      ? 'info'
                      : 'warning'
                }
                dot
              >
                {t(`business.paymentStatus.${paymentStatus}`)}
              </Badge>
              <Badge variant="neutral">{sale.currency}</Badge>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface-muted/50 p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-content-muted">
                  {t('business.saleForm.salePrice')}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-content">
                  <Money
                    amountMinor={sale.salePriceMinor}
                    currency={sale.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-content-muted">
                  {t('business.saleDetail.collected')}
                </p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-content">
                  <Money
                    amountMinor={paidMinor}
                    currency={sale.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </p>
                {outstandingMinor > 0 && (
                  <p className="text-xs font-semibold tabular-nums text-warning-700 dark:text-warning-300">
                    {t('business.saleDetail.outstanding', {
                      amount: money.format(outstandingMinor, sale.currency),
                    })}
                  </p>
                )}
              </div>
            </div>
            <div
              className="mt-3 h-2 overflow-hidden rounded-pill bg-surface"
              role="progressbar"
              aria-label={t('business.saleDetail.paidPercent', { percent: progress })}
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-pill bg-primary-gradient transition-[width] duration-500 ease-premium motion-reduce:transition-none"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-content-muted">{t('business.saleForm.soldAt')}</dt>
              <dd className="flex items-center gap-1.5 font-semibold text-content">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {money.formatDate(sale.soldAt, { dateStyle: 'medium' })}
              </dd>
            </div>
            <div>
              <dt className="text-content-muted">{t('business.saleForm.wallet')}</dt>
              <dd className="flex items-center gap-1.5 font-semibold text-content">
                <WalletCards className="h-3.5 w-3.5" aria-hidden="true" />
                {wallet ? walletLabel(wallet, t) : t('business.saleDetail.noWallet')}
              </dd>
            </div>
            <div>
              <dt className="text-content-muted">{t('business.saleForm.warrantyEnd')}</dt>
              <dd
                className={`flex items-center gap-1.5 font-semibold ${
                  warrantyAlert === 'expired'
                    ? 'text-expense-700 dark:text-expense-300'
                    : warrantyAlert
                      ? 'text-warning-700 dark:text-warning-300'
                      : 'text-content'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {sale.warrantyEndDate
                  ? money.formatDate(`${sale.warrantyEndDate}T12:00:00`, { dateStyle: 'medium' })
                  : t('business.itemDetail.noWarranty')}
              </dd>
            </div>
            <div>
              <dt className="text-content-muted">{t('business.saleForm.profit')}</dt>
              <dd
                className={`font-bold tabular-nums ${
                  profitMinor >= 0
                    ? 'text-income-700 dark:text-income-300'
                    : 'text-expense-700 dark:text-expense-300'
                }`}
              >
                <Money
                  amountMinor={profitMinor}
                  currency={sale.currency}
                  convert={false}
                  currencyDisplay="code"
                />
              </dd>
            </div>
          </dl>

          {sale.note && (
            <p className="whitespace-pre-line rounded-2xl border border-line bg-surface-muted/30 p-4 text-sm leading-6 text-content-muted">
              {sale.note}
            </p>
          )}

          {sale.debtId && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning-200 bg-warning-50 p-4 text-sm text-warning-800 dark:border-warning-500/25 dark:bg-warning-500/10 dark:text-warning-200">
              <span className="flex items-center gap-2">
                <HandCoins className="h-4 w-4 shrink-0" aria-hidden="true" />
                {outstandingMinor > 0
                  ? t('business.saleDetail.receivableOpen')
                  : t('business.saleDetail.receivableSettled')}
              </span>
              <Button variant="secondary" size="sm" onClick={onOpenDebts}>
                {t('business.saleDetail.openDebts')}
              </Button>
            </div>
          )}

          <section className="space-y-3 rounded-2xl border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold text-content">
                <ReceiptText className="h-4 w-4" aria-hidden="true" />
                {t('business.adjustments.title')}
              </p>
              <div className="flex flex-wrap gap-2 text-xs">
                {refundsMinor > 0 && (
                  <Badge variant="danger" size="sm">
                    {t('business.adjustments.refundTotal', {
                      amount: money.format(refundsMinor, sale.currency),
                    })}
                  </Badge>
                )}
                {replacementsMinor > 0 && (
                  <Badge variant="warning" size="sm">
                    {t('business.adjustments.replacementTotal', {
                      amount: money.format(replacementsMinor, sale.currency),
                    })}
                  </Badge>
                )}
              </div>
            </div>
            {activeAdjustments.length === 0 ? (
              <p className="text-sm text-content-muted">{t('business.adjustments.empty')}</p>
            ) : (
              <ul className="space-y-2">
                {activeAdjustments.map((adjustment) => (
                  <li
                    key={adjustment.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/40 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-content">
                        {t(`business.adjustments.kinds.${adjustment.kind}`)}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">
                          {money.format(adjustment.amountMinor, sale.currency)}
                        </span>
                      </p>
                      <p className="truncate text-xs text-content-muted">
                        {money.formatDate(adjustment.occurredAt, { dateStyle: 'medium' })}
                        {adjustment.note ? ` · ${adjustment.note}` : ''}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('common.delete')}
                      onClick={() => setDeleteTarget(adjustment)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </PlanningEditor>

      <Dialog
        open={adjusting}
        onClose={() => setAdjusting(false)}
        title={t('business.adjustments.addTitle')}
        description={t('business.adjustments.addDescription')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjusting(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" form="business-adjustment-form" loading={saving}>
              {t('business.adjustments.save')}
            </Button>
          </>
        }
      >
        <form
          id="business-adjustment-form"
          className="space-y-3"
          onSubmit={(event) => void submitAdjustment(event)}
          noValidate
        >
          {adjustError && (
            <p
              role="alert"
              className="rounded-xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
            >
              {adjustError}
            </p>
          )}
          <Select
            label={t('business.adjustments.kind')}
            value={kind}
            onChange={(event) => setKind(event.currentTarget.value as BusinessAdjustmentKind)}
            options={[
              { value: 'refund', label: t('business.adjustments.kinds.refund') },
              { value: 'replacement', label: t('business.adjustments.kinds.replacement') },
            ]}
          />
          {kind === 'refund' && (
            <Select
              label={t('business.adjustments.refundDisposition')}
              value={refundDisposition}
              onChange={(event) =>
                setRefundDisposition(event.currentTarget.value as RefundDisposition)
              }
              options={[
                {
                  value: 'return_to_stock',
                  label: t('business.adjustments.dispositions.return_to_stock'),
                },
                { value: 'loss', label: t('business.adjustments.dispositions.loss') },
              ]}
            />
          )}
          <CurrencyInput
            label={t('business.adjustments.amount')}
            currency={sale.currency}
            value={amount}
            onValueChange={(value) => setAmount(value ?? null)}
          />
          <DatePicker
            label={t('business.adjustments.date')}
            value={occurredAt}
            onChange={(event) => setOccurredAt(event.currentTarget.value)}
          />
          <Input
            label={t('business.adjustments.note')}
            value={note}
            onChange={(event) => setNote(event.currentTarget.value)}
            autoComplete="off"
          />
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== undefined}
        onClose={() => setDeleteTarget(undefined)}
        onConfirm={() => void confirmDeleteAdjustment()}
        title={t('business.adjustments.deleteTitle')}
        description={t('business.adjustments.deleteDescription')}
        confirmLabel={t('common.delete')}
        loading={deleting}
      />
    </>
  );
}
