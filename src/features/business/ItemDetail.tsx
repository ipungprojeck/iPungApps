import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  Copy,
  LockKeyhole,
  Pencil,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  UserRound,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Money } from '@/components/ui/Money';
import { useMoney } from '@/hooks/useMoney';
import {
  getExpiryAlert,
  getSaleOutstandingMinor,
  getSaleProfitMinor,
  getWarrantyAlert,
} from '@/lib/business-calculations';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { loadCredential } from '@/lib/vault-service';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import type {
  BusinessAdjustment,
  BusinessItem,
  BusinessItemStatus,
  BusinessSale,
  CredentialPayload,
} from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import { CredentialViewer } from './CredentialViewer';

const statusVariant: Record<
  BusinessItemStatus,
  'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'info'
> = {
  in_stock: 'success',
  reserved: 'info',
  sold: 'primary',
  expired: 'danger',
  refunded: 'warning',
};

interface ItemDetailProps {
  open: boolean;
  item: BusinessItem;
  sale?: BusinessSale;
  adjustments: readonly BusinessAdjustment[];
  debtPaidMinor: number;
  today: string;
  onClose: () => void;
  onEdit: () => void;
  onSell: () => void;
  onOpenSale: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function ItemDetail({
  open,
  item,
  sale,
  adjustments,
  debtPaidMinor,
  today,
  onClose,
  onEdit,
  onSell,
  onOpenSale,
  onDuplicate,
  onDelete,
}: ItemDetailProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const vaultKey = useVaultStore((state) => state.key);
  const [credential, setCredential] = useState<{
    itemId?: string;
    status: 'loading' | 'ready' | 'error';
    payload: CredentialPayload | null;
    errorKey: string;
  }>({ status: 'loading', payload: null, errorKey: 'finance.errors.unexpected' });

  useEffect(() => {
    if (!open || !vaultKey || !user) return;
    let active = true;
    loadCredential(user.id, item.id, vaultKey)
      .then((payload) => {
        if (!active) return;
        setCredential({
          itemId: item.id,
          status: 'ready',
          payload,
          errorKey: 'finance.errors.unexpected',
        });
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setCredential({
          itemId: item.id,
          status: 'error',
          payload: null,
          errorKey: getFinanceErrorMessage(caught),
        });
      });
    return () => {
      active = false;
    };
  }, [open, item.id, vaultKey, user]);

  const credentialPending = credential.itemId !== item.id;

  const expiryAlert = getExpiryAlert(item, today);
  const warrantyAlert = sale ? getWarrantyAlert(sale, today) : null;
  const profitMinor = sale ? getSaleProfitMinor(sale, adjustments) : null;
  const outstandingMinor = sale ? getSaleOutstandingMinor(sale, debtPaidMinor) : 0;
  const sellable = item.status === 'in_stock' || item.status === 'reserved';

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={item.name}
      description={t('business.itemDetail.description')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
          <Button
            variant="ghost"
            leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
            onClick={onDuplicate}
          >
            {t('business.items.duplicate')}
          </Button>
          <Button
            variant="ghost"
            leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
            onClick={onDelete}
          >
            {t('common.delete')}
          </Button>
          {sale ? (
            <Button
              leftIcon={<Receipt className="h-4 w-4" aria-hidden="true" />}
              onClick={onOpenSale}
            >
              {t('business.itemDetail.openSale')}
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                onClick={onEdit}
              >
                {t('business.items.edit')}
              </Button>
              {sellable && (
                <Button
                  leftIcon={<ShoppingCart className="h-4 w-4" aria-hidden="true" />}
                  onClick={onSell}
                >
                  {t('business.items.markSold')}
                </Button>
              )}
            </>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">
              {item.platform || t('business.itemDetail.noPlatform')}
            </p>
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-content-muted">
              {!vaultKey ? (
                <>
                  <LockKeyhole className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('business.itemDetail.vaultLockedLabel')}</span>
                </>
              ) : credentialPending || credential.status === 'loading' ? (
                <span className="truncate">{t('common.loading')}</span>
              ) : credential.payload?.email ? (
                <span className="truncate">{credential.payload.email}</span>
              ) : (
                <span>{t('business.itemDetail.noEmail')}</span>
              )}
            </p>
            <p className="mt-0.5 text-sm text-content-muted">
              {item.supplier || t('business.itemDetail.noSupplier')}
              <span aria-hidden="true"> · </span>
              {t('business.itemDetail.boughtOn', {
                date: money.formatDate(`${item.buyDate}T12:00:00`, { dateStyle: 'medium' }),
              })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={statusVariant[item.status]} dot>
              {t(`business.status.${item.status}`)}
            </Badge>
            <Badge variant="neutral">{item.currency}</Badge>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-line bg-surface-muted/50 p-4">
            <p className="text-xs font-semibold text-content-muted">
              {t('business.itemDetail.buyPrice')}
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-content">
              <Money
                amountMinor={item.buyPriceMinor}
                currency={item.currency}
                convert={false}
                currencyDisplay="code"
              />
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-surface-muted/50 p-4">
            <p className="text-xs font-semibold text-content-muted">
              {t('business.itemDetail.plannedPrice')}
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-content">
              <Money
                amountMinor={item.plannedSellPriceMinor}
                currency={item.currency}
                convert={false}
                currencyDisplay="code"
              />
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-surface-muted/50 p-4">
            <p className="text-xs font-semibold text-content-muted">
              {t('business.itemDetail.plannedProfit')}
            </p>
            <p
              className={`mt-1 text-lg font-bold tabular-nums ${
                item.plannedSellPriceMinor - item.buyPriceMinor >= 0
                  ? 'text-income-700 dark:text-income-300'
                  : 'text-expense-700 dark:text-expense-300'
              }`}
            >
              <Money
                amountMinor={item.plannedSellPriceMinor - item.buyPriceMinor}
                currency={item.currency}
                convert={false}
                currencyDisplay="code"
              />
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {item.expiryDate && (
            <Badge
              variant={expiryAlert === 'expired' ? 'danger' : expiryAlert ? 'warning' : 'neutral'}
            >
              <span className="flex items-center gap-1">
                <CalendarDays className="h-3 w-3" aria-hidden="true" />
                {t('business.itemDetail.expiry', {
                  date: money.formatDate(`${item.expiryDate}T12:00:00`, { dateStyle: 'medium' }),
                })}
              </span>
            </Badge>
          )}
          {item.warrantyDays != null && (
            <Badge variant="neutral">
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {t('business.itemDetail.warrantyDays', { count: item.warrantyDays })}
              </span>
            </Badge>
          )}
        </div>

        {item.notes && (
          <p className="whitespace-pre-line rounded-2xl border border-line bg-surface-muted/30 p-4 text-sm leading-6 text-content-muted">
            {item.notes}
          </p>
        )}

        {sale && (
          <section className="rounded-2xl border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold text-content">
                <UserRound className="h-4 w-4" aria-hidden="true" />
                {t('business.itemDetail.saleTitle')}
              </p>
              <Badge
                variant={
                  sale.paymentStatus === 'paid'
                    ? 'success'
                    : sale.paymentStatus === 'partial'
                      ? 'info'
                      : 'warning'
                }
              >
                {t(`business.paymentStatus.${sale.paymentStatus}`)}
              </Badge>
            </div>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-content-muted">{t('business.saleForm.buyerName')}</dt>
                <dd className="font-semibold text-content">
                  {sale.buyerName}
                  {sale.buyerContact ? ` · ${sale.buyerContact}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">{t('business.saleForm.soldAt')}</dt>
                <dd className="font-semibold text-content">
                  {money.formatDate(sale.soldAt, { dateStyle: 'medium' })}
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">{t('business.saleForm.salePrice')}</dt>
                <dd className="font-semibold tabular-nums text-content">
                  <Money
                    amountMinor={sale.salePriceMinor}
                    currency={sale.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">{t('business.saleForm.remaining')}</dt>
                <dd className="font-semibold tabular-nums text-content">
                  <Money
                    amountMinor={outstandingMinor}
                    currency={sale.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">{t('business.saleForm.profit')}</dt>
                <dd
                  className={`font-semibold tabular-nums ${
                    (profitMinor ?? 0) >= 0
                      ? 'text-income-700 dark:text-income-300'
                      : 'text-expense-700 dark:text-expense-300'
                  }`}
                >
                  <Money
                    amountMinor={profitMinor ?? 0}
                    currency={sale.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">{t('business.saleForm.warrantyEnd')}</dt>
                <dd className="font-semibold text-content">
                  {sale.warrantyEndDate ? (
                    <span
                      className={
                        warrantyAlert === 'expired'
                          ? 'text-expense-700 dark:text-expense-300'
                          : warrantyAlert
                            ? 'text-warning-700 dark:text-warning-300'
                            : undefined
                      }
                    >
                      {money.formatDate(`${sale.warrantyEndDate}T12:00:00`, {
                        dateStyle: 'medium',
                      })}
                    </span>
                  ) : (
                    t('business.itemDetail.noWarranty')
                  )}
                </dd>
              </div>
            </dl>
            {sale.note && <p className="mt-3 text-sm text-content-muted">{sale.note}</p>}
          </section>
        )}

        <section className="space-y-3 rounded-2xl border border-line p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold text-content">
              {vaultKey ? (
                <ShieldCheck
                  className="h-4 w-4 text-income-700 dark:text-income-300"
                  aria-hidden="true"
                />
              ) : (
                <LockKeyhole
                  className="h-4 w-4 text-warning-700 dark:text-warning-300"
                  aria-hidden="true"
                />
              )}
              {t('business.credentials.title')}
            </p>
            {!vaultKey && (
              <Badge variant="warning" size="sm">
                {t('business.vault.lockedBadge')}
              </Badge>
            )}
          </div>
          {!vaultKey ? (
            <p className="text-sm text-content-muted">{t('business.itemDetail.vaultLocked')}</p>
          ) : credentialPending || credential.status === 'loading' ? (
            <p className="text-sm text-content-muted">{t('common.loading')}</p>
          ) : credential.status === 'error' ? (
            <p role="alert" className="text-sm text-expense-700 dark:text-expense-300">
              {t(credential.errorKey)}
            </p>
          ) : credential.payload ? (
            <CredentialViewer payload={credential.payload} />
          ) : (
            <p className="text-sm text-content-muted">{t('business.credentials.empty')}</p>
          )}
        </section>
      </div>
    </PlanningEditor>
  );
}
