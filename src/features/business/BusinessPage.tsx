import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  Copy,
  Download,
  Eye,
  LockKeyhole,
  Package,
  PackageCheck,
  Pencil,
  Percent,
  Plus,
  ShoppingCart,
  ShoppingBag,
  Trash2,
  TrendingUp,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Money } from '@/components/ui/Money';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { Tabs } from '@/components/ui/Tabs';
import { db } from '@/db';
import { calculateWalletBalances } from '@/lib/balances';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import {
  EXPIRY_ALERT_DAYS,
  WARRANTY_ALERT_DAYS,
  getExpiryAlert,
  getProfitMarginPercent,
  getSaleDisplayPaymentStatus,
  getSaleOutstandingMinor,
  getSaleProfitMinor,
  getSaleRealizedProfitMinor,
  getWarrantyAlert,
} from '@/lib/business-calculations';
import {
  deleteBusinessItem,
  deleteBusinessSale,
  duplicateBusinessItem,
} from '@/lib/business-service';
import { getCurrencyFractionDigits } from '@/lib/currency';
import { downloadBlob, stringifyCsv, type CsvCell } from '@/lib/data-portability';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { cn } from '@/lib/utils';
import { loadCredential } from '@/lib/vault-service';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { vaultAutoLockMs } from '@/lib/app-lock';
import type {
  AccountCredential,
  BusinessAdjustment,
  BusinessItem,
  BusinessItemStatus,
  BusinessSale,
  CurrencyCode,
  Debt,
  DebtPayment,
  SalePaymentStatus,
  VaultMeta,
  Wallet as WalletRecord,
  Transaction,
} from '@/types';
import { PlanningCollection, PlanningItem } from '@/features/planning-shared/PlanningCollection';
import { PlanningLoading, PlanningShell } from '@/features/planning-shared/PlanningShell';
import { todayDate } from '@/features/planning-shared/planning-utils';
import { BulkSaleDialog } from './BulkSaleDialog';
import { ItemDetail } from './ItemDetail';
import { ItemForm } from './ItemForm';
import { SaleDetail } from './SaleDetail';
import { SaleForm } from './SaleForm';
import { VaultPanel } from './VaultPanel';

interface BusinessData {
  items: BusinessItem[];
  sales: BusinessSale[];
  adjustments: BusinessAdjustment[];
  credentials: AccountCredential[];
  wallets: WalletRecord[];
  debts: Debt[];
  debtPayments: DebtPayment[];
  transactions: Transaction[];
  vaultMeta: VaultMeta | undefined;
}

type BusinessTab = 'overview' | 'inventory' | 'sales';
type StatusFilter = 'all' | BusinessItemStatus;
type PaymentFilter = 'all' | SalePaymentStatus;

interface ConvertedTotal {
  total: number;
  missing: boolean;
  hasData: boolean;
}

interface EditorState {
  open: boolean;
  id?: string;
}

interface SaleEditorState {
  itemId: string;
  saleId?: string;
}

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

const paymentVariant: Record<SalePaymentStatus, 'success' | 'warning' | 'info'> = {
  paid: 'success',
  pending: 'warning',
  partial: 'info',
};

function StatusBadge({ status }: { status: BusinessItemStatus }) {
  const { t } = useTranslation();
  return (
    <Badge variant={statusVariant[status]} dot size="sm">
      {t(`business.status.${status}`)}
    </Badge>
  );
}

function PaymentBadge({ status }: { status: SalePaymentStatus }) {
  const { t } = useTranslation();
  return (
    <Badge variant={paymentVariant[status]} size="sm">
      {t(`business.paymentStatus.${status}`)}
    </Badge>
  );
}

function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={label}
      className="h-4 w-4 shrink-0 cursor-pointer rounded border-line-strong text-brand-600 accent-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
    />
  );
}

function ChartCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="mb-3">
        <p className="font-semibold text-content">{title}</p>
        <p className="text-xs text-content-muted">{hint}</p>
      </div>
      <div className="h-60 min-w-0">{children}</div>
    </section>
  );
}

export default function BusinessPage() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const navigate = useNavigate();
  useDocumentTitle(t('business.title'));
  const today = todayDate();
  const vaultKey = useVaultStore((state) => state.key);
  const vaultAutoLockMinutes = useAuthStore((state) => state.settings?.vaultAutoLockMinutes ?? 5);

  const [tab, setTab] = useState<BusinessTab>('overview');
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [saleSearch, setSaleSearch] = useState('');
  const [salePlatformFilter, setSalePlatformFilter] = useState('all');
  const [saleFromDate, setSaleFromDate] = useState('');
  const [saleToDate, setSaleToDate] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editor, setEditor] = useState<EditorState>({ open: false });
  const [saleEditor, setSaleEditor] = useState<SaleEditorState>();
  const [detailItemId, setDetailItemId] = useState<string>();
  const [detailSaleId, setDetailSaleId] = useState<string>();
  const [bulkOpen, setBulkOpen] = useState(false);
  const [deleteItemTarget, setDeleteItemTarget] = useState<BusinessItem>();
  const [deleteSaleTarget, setDeleteSaleTarget] = useState<BusinessSale>();
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const data = useLiveQuery<BusinessData | undefined>(async () => {
    if (!user) return undefined;
    const [
      items,
      sales,
      adjustments,
      credentials,
      wallets,
      debts,
      debtPayments,
      transactions,
      vaultMeta,
    ] = await Promise.all([
      db.businessItems
        .where('userId')
        .equals(user.id)
        .filter((item) => !item.deletedAt)
        .toArray(),
      db.businessSales
        .where('userId')
        .equals(user.id)
        .filter((sale) => !sale.deletedAt)
        .toArray(),
      db.businessAdjustments
        .where('userId')
        .equals(user.id)
        .filter((adjustment) => !adjustment.deletedAt)
        .toArray(),
      db.accountCredentials
        .where('userId')
        .equals(user.id)
        .filter((row) => !row.deletedAt)
        .toArray(),
      db.wallets
        .where('userId')
        .equals(user.id)
        .filter((wallet) => !wallet.deletedAt)
        .toArray(),
      db.debts
        .where('userId')
        .equals(user.id)
        .filter((debt) => !debt.deletedAt)
        .toArray(),
      db.debtPayments
        .where('userId')
        .equals(user.id)
        .filter((payment) => !payment.deletedAt)
        .toArray(),
      db.transactions.where('userId').equals(user.id).toArray(),
      db.vaultMeta.get(user.id),
    ]);
    items.sort((left, right) => right.buyDate.localeCompare(left.buyDate));
    sales.sort((left, right) => right.soldAt.localeCompare(left.soldAt));
    wallets.sort((left, right) => left.name.localeCompare(right.name));
    return {
      items,
      sales,
      adjustments,
      credentials,
      wallets,
      debts,
      debtPayments,
      transactions,
      vaultMeta,
    };
  }, [user?.id]);

  useEffect(() => {
    if (!vaultKey) return;
    const idleLimit = vaultAutoLockMs(vaultAutoLockMinutes);
    const check = () => {
      const state = useVaultStore.getState();
      if (state.key && Date.now() - state.lastActivity >= idleLimit) {
        state.lock();
        toast.info(t('business.vault.autoLocked'));
      }
    };
    check();
    if (!useVaultStore.getState().key) return;
    let lastTouch = 0;
    const activity = () => {
      const now = Date.now();
      if (now - lastTouch > 5_000) {
        lastTouch = now;
        useVaultStore.getState().touch();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    window.addEventListener('touchstart', activity);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(check, 15_000);
    return () => {
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
      window.removeEventListener('touchstart', activity);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, [vaultAutoLockMinutes, vaultKey, t]);

  const itemById = useMemo(
    () => new Map((data?.items ?? []).map((item) => [item.id, item])),
    [data?.items],
  );
  const saleByItemId = useMemo(() => {
    const map = new Map<string, BusinessSale>();
    for (const sale of data?.sales ?? []) map.set(sale.businessItemId, sale);
    return map;
  }, [data?.sales]);
  const saleById = useMemo(
    () => new Map((data?.sales ?? []).map((sale) => [sale.id, sale])),
    [data?.sales],
  );
  const credentials = data?.credentials;
  const [emailByItemId, setEmailByItemId] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    let active = true;
    const loadEmails = async () => {
      if (!vaultKey || !user || !credentials) {
        setEmailByItemId(new Map());
        return;
      }
      const next = new Map<string, string>();
      for (const row of credentials) {
        try {
          const payload = await loadCredential(user.id, row.businessItemId, vaultKey);
          if (!active) return;
          if (payload?.email) next.set(row.businessItemId, payload.email);
        } catch {
          // One undecryptable row must not hide the rest of the vault entries.
        }
      }
      if (active) setEmailByItemId(next);
    };
    void loadEmails();
    return () => {
      active = false;
    };
  }, [vaultKey, user, credentials]);

  const adjustmentsBySale = useMemo(() => {
    const map = new Map<string, BusinessAdjustment[]>();
    for (const adjustment of data?.adjustments ?? []) {
      const list = map.get(adjustment.saleId) ?? [];
      list.push(adjustment);
      map.set(adjustment.saleId, list);
    }
    return map;
  }, [data?.adjustments]);
  const debtPaidBySale = useMemo(() => {
    const paymentsByDebt = new Map<string, number>();
    for (const payment of data?.debtPayments ?? []) {
      paymentsByDebt.set(
        payment.debtId,
        (paymentsByDebt.get(payment.debtId) ?? 0) + payment.amountMinor,
      );
    }
    const map = new Map<string, number>();
    for (const sale of data?.sales ?? []) {
      if (sale.debtId) map.set(sale.id, paymentsByDebt.get(sale.debtId) ?? 0);
    }
    return map;
  }, [data?.debtPayments, data?.sales]);

  const convert = money.convert;
  const sumConverted = useCallback(
    (entries: Array<{ amountMinor: number; currency: CurrencyCode }>): ConvertedTotal => {
      let total = 0;
      let missing = false;
      for (const entry of entries) {
        const converted = convert(entry.amountMinor, entry.currency);
        if (converted == null) missing = true;
        else total += converted;
      }
      return { total, missing, hasData: entries.length > 0 };
    },
    [convert],
  );

  const summary = useMemo(() => {
    const items = data?.items ?? [];
    const sales = data?.sales ?? [];
    const capital = sumConverted(
      items.map((item) => ({ amountMinor: item.buyPriceMinor, currency: item.currency })),
    );
    const revenue = sumConverted(
      sales.map((sale) => ({ amountMinor: sale.salePriceMinor, currency: sale.currency })),
    );
    const realizedProfit = sumConverted(
      sales.map((sale) => ({
        amountMinor: getSaleRealizedProfitMinor(
          sale,
          adjustmentsBySale.get(sale.id) ?? [],
          debtPaidBySale.get(sale.id) ?? 0,
        ),
        currency: sale.currency,
      })),
    );
    const pending = sumConverted(
      sales
        .map((sale) => ({
          amountMinor: getSaleOutstandingMinor(sale, debtPaidBySale.get(sale.id) ?? 0),
          currency: sale.currency,
        }))
        .filter((entry) => entry.amountMinor > 0),
    );
    const margin =
      revenue.missing || realizedProfit.missing
        ? null
        : getProfitMarginPercent(realizedProfit.total, revenue.total);
    return {
      capital,
      revenue,
      realizedProfit,
      pending,
      margin,
      inStockCount: items.filter((item) => item.status === 'in_stock' || item.status === 'reserved')
        .length,
      soldCount: sales.length,
      pendingCount: sales.filter(
        (sale) => getSaleOutstandingMinor(sale, debtPaidBySale.get(sale.id) ?? 0) > 0,
      ).length,
    };
  }, [data?.items, data?.sales, adjustmentsBySale, debtPaidBySale, sumConverted]);

  const platformOptions = useMemo(() => {
    const platforms = new Set((data?.items ?? []).map((item) => item.platform).filter(Boolean));
    return [...platforms].sort((left, right) => left.localeCompare(right));
  }, [data?.items]);
  const supplierOptions = useMemo(() => {
    const suppliers = new Set(
      (data?.items ?? []).map((item) => item.supplier ?? '').filter((value) => value !== ''),
    );
    return [...suppliers].sort((left, right) => left.localeCompare(right));
  }, [data?.items]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const items = data?.items ?? [];
    return items.filter((item) => {
      const sale = saleByItemId.get(item.id);
      if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (supplierFilter !== 'all' && (item.supplier ?? '') !== supplierFilter) return false;
      if (fromDate && item.buyDate < fromDate) return false;
      if (toDate && item.buyDate > toDate) return false;
      if (!query) return true;
      const haystack = [
        item.name,
        item.platform,
        item.supplier ?? '',
        item.notes ?? '',
        sale?.buyerName ?? '',
        sale?.buyerContact ?? '',
        vaultKey ? (emailByItemId.get(item.id) ?? '') : '',
      ]
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(query);
    });
  }, [
    data?.items,
    saleByItemId,
    search,
    platformFilter,
    statusFilter,
    supplierFilter,
    fromDate,
    toDate,
    emailByItemId,
    vaultKey,
  ]);

  const filteredSales = useMemo(() => {
    const query = saleSearch.trim().toLocaleLowerCase();
    const sales = data?.sales ?? [];
    return sales.filter((sale) => {
      const item = itemById.get(sale.businessItemId);
      const platform = item?.platform ?? '';
      if (salePlatformFilter !== 'all' && platform !== salePlatformFilter) return false;
      if (paymentFilter !== 'all') {
        const status = getSaleDisplayPaymentStatus(sale, debtPaidBySale.get(sale.id) ?? 0);
        if (status !== paymentFilter) return false;
      }
      const soldDate = sale.soldAt.slice(0, 10);
      if (saleFromDate && soldDate < saleFromDate) return false;
      if (saleToDate && soldDate > saleToDate) return false;
      if (!query) return true;
      const haystack = [
        item?.name ?? '',
        platform,
        sale.buyerName,
        sale.buyerContact ?? '',
        sale.note ?? '',
      ]
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(query);
    });
  }, [
    data?.sales,
    itemById,
    debtPaidBySale,
    salePlatformFilter,
    paymentFilter,
    saleFromDate,
    saleToDate,
    saleSearch,
  ]);

  const alerts = useMemo(() => {
    const entries: Array<{
      key: string;
      kind: 'expiry' | 'warranty';
      level: 'expired' | 'soon';
      itemId: string;
      saleId?: string;
      title: string;
      subtitle: string;
    }> = [];
    for (const item of data?.items ?? []) {
      const level = getExpiryAlert(item, today);
      if (!level) continue;
      entries.push({
        key: `expiry-${item.id}`,
        kind: 'expiry',
        level,
        itemId: item.id,
        title: item.name,
        subtitle: t('business.alerts.expirySubtitle', {
          date: money.formatDate(`${item.expiryDate}T12:00:00`, { dateStyle: 'medium' }),
        }),
      });
    }
    for (const sale of data?.sales ?? []) {
      const level = getWarrantyAlert(sale, today);
      const item = itemById.get(sale.businessItemId);
      if (!level || !item) continue;
      entries.push({
        key: `warranty-${sale.id}`,
        kind: 'warranty',
        level,
        itemId: item.id,
        saleId: sale.id,
        title: `${item.name} · ${sale.buyerName}`,
        subtitle: t('business.alerts.warrantySubtitle', {
          date: money.formatDate(`${sale.warrantyEndDate}T12:00:00`, { dateStyle: 'medium' }),
        }),
      });
    }
    return entries.sort((left, right) =>
      left.level === right.level ? 0 : left.level === 'expired' ? -1 : 1,
    );
  }, [data?.items, data?.sales, itemById, today, money, t]);

  const monthlyData = useMemo(() => {
    const months: Array<{ key: string; label: string; profit: number }> = [];
    const base = new Date();
    for (let index = 5; index >= 0; index -= 1) {
      const date = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - index, 1));
      const key = date.toISOString().slice(0, 7);
      months.push({
        key,
        label: new Intl.DateTimeFormat(money.intlLocale, { month: 'short' }).format(date),
        profit: 0,
      });
    }
    for (const sale of data?.sales ?? []) {
      const month = months.find((entry) => entry.key === sale.soldAt.slice(0, 7));
      if (!month) continue;
      const converted = money.convert(
        getSaleRealizedProfitMinor(
          sale,
          adjustmentsBySale.get(sale.id) ?? [],
          debtPaidBySale.get(sale.id) ?? 0,
        ),
        sale.currency,
      );
      if (converted != null) month.profit += converted;
    }
    return months;
  }, [data?.sales, adjustmentsBySale, debtPaidBySale, money]);

  const platformData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const sale of data?.sales ?? []) {
      const item = itemById.get(sale.businessItemId);
      if (!item) continue;
      const converted = money.convert(sale.salePriceMinor, sale.currency);
      if (converted == null) continue;
      totals.set(item.platform, (totals.get(item.platform) ?? 0) + converted);
    }
    return [...totals.entries()]
      .map(([platform, revenue]) => ({ platform, revenue }))
      .sort((left, right) => right.revenue - left.revenue);
  }, [data?.sales, itemById, money]);

  const bestSellerData = useMemo(() => {
    const counts = new Map<string, { name: string; units: number }>();
    for (const sale of data?.sales ?? []) {
      const item = itemById.get(sale.businessItemId);
      if (!item) continue;
      const key = item.name.trim().toLocaleLowerCase();
      const current = counts.get(key) ?? { name: item.name, units: 0 };
      current.units += 1;
      counts.set(key, current);
    }
    return [...counts.values()].sort((left, right) => right.units - left.units).slice(0, 5);
  }, [data?.sales, itemById]);

  const compactNumber = useMemo(
    () =>
      new Intl.NumberFormat(money.intlLocale, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format,
    [money.intlLocale],
  );

  const resetInventoryFilters = () => {
    setSearch('');
    setPlatformFilter('all');
    setStatusFilter('all');
    setSupplierFilter('all');
    setFromDate('');
    setToDate('');
  };

  const resetSaleFilters = () => {
    setSaleSearch('');
    setSalePlatformFilter('all');
    setPaymentFilter('all');
    setSaleFromDate('');
    setSaleToDate('');
  };

  const major = (minor: number, currency: CurrencyCode) =>
    minor / 10 ** getCurrencyFractionDigits(currency);

  const downloadCsv = (fileName: string, rows: CsvCell[][]) => {
    const started = downloadBlob(
      new Blob([stringifyCsv(rows)], { type: 'text/csv;charset=utf-8' }),
      fileName,
    );
    if (started) toast.success(t('business.export.success'));
    else toast.error(t('business.export.failed'));
  };

  const exportItems = (list: readonly BusinessItem[]) => {
    if (list.length === 0) {
      toast.info(t('business.export.empty'));
      return;
    }
    const rows: CsvCell[][] = [
      [
        t('business.form.name'),
        t('business.form.platform'),
        t('business.form.supplier'),
        t('business.form.status'),
        t('business.form.buyPrice'),
        t('business.form.plannedPrice'),
        t('business.table.buyDate'),
        t('business.form.currency'),
        t('business.table.expiry'),
        t('business.form.warrantyDays'),
        t('business.table.buyer'),
        t('business.form.notes'),
      ],
      ...list.map((item) => {
        const sale = saleByItemId.get(item.id);
        return [
          item.name,
          item.platform,
          item.supplier ?? '',
          t(`business.status.${item.status}`),
          major(item.buyPriceMinor, item.currency),
          major(item.plannedSellPriceMinor, item.currency),
          item.buyDate,
          item.currency,
          item.expiryDate ?? '',
          item.warrantyDays ?? '',
          sale?.buyerName ?? '',
          item.notes ?? '',
        ];
      }),
    ];
    downloadCsv(`ipungapps-business-items-${today}.csv`, rows);
  };

  const exportSales = (list: readonly BusinessSale[]) => {
    if (list.length === 0) {
      toast.info(t('business.export.empty'));
      return;
    }
    const rows: CsvCell[][] = [
      [
        t('business.saleForm.soldAt'),
        t('business.form.name'),
        t('business.form.platform'),
        t('business.saleForm.buyerName'),
        t('business.saleForm.buyerContact'),
        t('business.saleForm.salePrice'),
        t('business.saleForm.currencyLabel'),
        t('business.saleForm.profit'),
        t('business.saleDetail.collected'),
        t('business.saleForm.remaining'),
        t('business.saleForm.paymentStatus'),
        t('business.saleForm.warrantyEnd'),
        t('business.saleForm.note'),
      ],
      ...list.map((sale) => {
        const item = itemById.get(sale.businessItemId);
        const adjustments = adjustmentsBySale.get(sale.id) ?? [];
        const debtPaid = debtPaidBySale.get(sale.id) ?? 0;
        const status = getSaleDisplayPaymentStatus(sale, debtPaid);
        return [
          sale.soldAt.slice(0, 10),
          item?.name ?? '',
          item?.platform ?? '',
          sale.buyerName,
          sale.buyerContact ?? '',
          major(sale.salePriceMinor, sale.currency),
          sale.currency,
          major(getSaleProfitMinor(sale, adjustments), sale.currency),
          major(sale.salePriceMinor - getSaleOutstandingMinor(sale, debtPaid), sale.currency),
          major(getSaleOutstandingMinor(sale, debtPaid), sale.currency),
          t(`business.paymentStatus.${status}`),
          sale.warrantyEndDate ?? '',
          sale.note ?? '',
        ];
      }),
    ];
    downloadCsv(`ipungapps-business-sales-${today}.csv`, rows);
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  };

  const toggleAllVisible = () => {
    const visible = filteredItems.map((item) => item.id);
    const allSelected = visible.every((id) => selectedIds.includes(id));
    setSelectedIds((current) =>
      allSelected
        ? current.filter((id) => !visible.includes(id))
        : [...new Set([...current, ...visible])],
    );
  };

  const confirmDeleteItem = async () => {
    if (!user || !deleteItemTarget) return;
    const targetId = deleteItemTarget.id;
    setDeleting(true);
    try {
      await deleteBusinessItem(user.id, targetId);
      setSelectedIds((current) => current.filter((id) => id !== targetId));
      setDeleteItemTarget(undefined);
      toast.success(t('business.items.deleted'));
    } catch (caught) {
      toast.error(t(getFinanceErrorMessage(caught)));
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteSale = async () => {
    if (!user || !deleteSaleTarget) return;
    const targetId = deleteSaleTarget.id;
    setDeleting(true);
    try {
      await deleteBusinessSale(user.id, targetId);
      setDeleteSaleTarget(undefined);
      toast.success(t('business.sales.deleted'));
    } catch (caught) {
      toast.error(t(getFinanceErrorMessage(caught)));
    } finally {
      setDeleting(false);
    }
  };

  const confirmBulkDelete = async () => {
    if (!user) return;
    setDeleting(true);
    let deleted = 0;
    let firstError: string | undefined;
    for (const id of selectedIds) {
      try {
        await deleteBusinessItem(user.id, id);
        deleted += 1;
      } catch (caught) {
        firstError ??= getFinanceErrorMessage(caught);
      }
    }
    setDeleting(false);
    setBulkDeleteOpen(false);
    if (deleted > 0) toast.success(t('business.bulk.deletedCount', { count: deleted }));
    if (firstError) toast.error(t(firstError));
    setSelectedIds((current) => current.filter((id) => !selectedIds.includes(id)));
  };

  const duplicateItem = async (item: BusinessItem) => {
    if (!user) return;
    try {
      await duplicateBusinessItem(user.id, item.id);
      toast.success(t('business.items.duplicated'));
    } catch (caught) {
      toast.error(t(getFinanceErrorMessage(caught)));
    }
  };

  if (!user) return null;

  const editingItem = editor.id ? itemById.get(editor.id) : undefined;
  const saleItem = saleEditor ? itemById.get(saleEditor.itemId) : undefined;
  const editingSale = saleEditor?.saleId ? saleById.get(saleEditor.saleId) : undefined;
  const detailItem = detailItemId ? itemById.get(detailItemId) : undefined;
  const detailItemSale = detailItem ? saleByItemId.get(detailItem.id) : undefined;
  const detailSale = detailSaleId ? saleById.get(detailSaleId) : undefined;
  const detailSaleItem = detailSale ? itemById.get(detailSale.businessItemId) : undefined;
  const selectedSellable = (data?.items ?? []).filter(
    (item) =>
      selectedIds.includes(item.id) && (item.status === 'in_stock' || item.status === 'reserved'),
  );

  const filtersActive =
    search.trim() !== '' ||
    platformFilter !== 'all' ||
    statusFilter !== 'all' ||
    supplierFilter !== 'all' ||
    fromDate !== '' ||
    toDate !== '';

  const renderInventory = () => {
    if (data === undefined) return null;
    if (filteredItems.length === 0) {
      return filtersActive ? (
        <EmptyState
          icon={Package}
          title={t('business.filters.emptyTitle')}
          description={t('business.filters.emptyDescription')}
          action={
            <Button variant="secondary" onClick={resetInventoryFilters}>
              {t('business.filters.reset')}
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={ShoppingBag}
          title={t('business.inventory.emptyTitle')}
          description={t('business.inventory.emptyDescription')}
          action={
            <Button
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setEditor({ open: true })}
            >
              {t('business.add')}
            </Button>
          }
        />
      );
    }
    const allVisibleSelected = filteredItems.every((item) => selectedIds.includes(item.id));

    return (
      <div className="space-y-3">
        <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-card md:block">
          <table className="w-full min-w-0 text-left text-sm">
            <thead className="bg-surface-muted/70 text-[11px] uppercase tracking-wide text-content-subtle">
              <tr>
                <th scope="col" className="w-10 px-3 py-2.5">
                  <Checkbox
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    label={t('business.table.selectAll')}
                  />
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t('business.table.item')}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t('business.form.status')}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  {t('business.form.buyPrice')}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  {t('business.form.plannedPrice')}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t('business.table.expiry')}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  {t('business.table.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredItems.map((item) => {
                const sale = saleByItemId.get(item.id);
                const itemEmail = emailByItemId.get(item.id);
                const expiry = getExpiryAlert(item, today);
                return (
                  <tr key={item.id} className="transition-colors hover:bg-surface-muted/40">
                    <td className="px-3 py-3">
                      <Checkbox
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelection(item.id)}
                        label={t('business.table.selectItem', { name: item.name })}
                      />
                    </td>
                    <td className="max-w-[16rem] px-3 py-3">
                      <button
                        type="button"
                        className="min-w-0 text-left"
                        onClick={() => setDetailItemId(item.id)}
                      >
                        <span className="block truncate font-semibold text-content hover:text-brand-700 dark:hover:text-brand-300">
                          {item.name}
                        </span>
                        <span className="block truncate text-xs text-content-muted">
                          {item.platform}
                          {item.supplier ? ` · ${item.supplier}` : ''}
                          {sale ? ` · ${sale.buyerName}` : ''}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-content-muted">
                          {vaultKey ? (
                            <span className="truncate">
                              {itemEmail || t('business.itemDetail.noEmail')}
                            </span>
                          ) : (
                            <>
                              <LockKeyhole className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {t('business.itemDetail.vaultLockedLabel')}
                              </span>
                            </>
                          )}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-content">
                      {money.format(item.buyPriceMinor, item.currency)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-content">
                      {money.format(item.plannedSellPriceMinor, item.currency)}
                    </td>
                    <td className="px-3 py-3">
                      {item.expiryDate ? (
                        <Badge
                          variant={expiry === 'expired' ? 'danger' : expiry ? 'warning' : 'neutral'}
                          size="sm"
                        >
                          {money.formatDate(`${item.expiryDate}T12:00:00`, { dateStyle: 'medium' })}
                        </Badge>
                      ) : (
                        <span className="text-xs text-content-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t('business.items.view')}
                          aria-label={t('business.items.view')}
                          onClick={() => setDetailItemId(item.id)}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {!sale && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('business.items.edit')}
                            aria-label={t('business.items.edit')}
                            onClick={() => setEditor({ open: true, id: item.id })}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t('business.items.duplicate')}
                          aria-label={t('business.items.duplicate')}
                          onClick={() => void duplicateItem(item)}
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {(item.status === 'in_stock' || item.status === 'reserved') && !sale && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('business.items.markSold')}
                            aria-label={t('business.items.markSold')}
                            onClick={() => setSaleEditor({ itemId: item.id })}
                          >
                            <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t('common.delete')}
                          aria-label={t('common.delete')}
                          disabled={Boolean(sale)}
                          onClick={() => setDeleteItemTarget(item)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <PlanningCollection label={t('business.tabs.inventory')} className="grid gap-3 md:hidden">
          {filteredItems.map((item, index) => {
            const sale = saleByItemId.get(item.id);
            const itemEmail = emailByItemId.get(item.id);
            const expiry = getExpiryAlert(item, today);
            return (
              <PlanningItem key={item.id} itemKey={item.id} index={index}>
                <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <Checkbox
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelection(item.id)}
                        label={t('business.table.selectItem', { name: item.name })}
                      />
                      <button
                        type="button"
                        className="min-w-0 text-left"
                        onClick={() => setDetailItemId(item.id)}
                      >
                        <p className="truncate font-semibold text-content">{item.name}</p>
                        <p className="flex min-w-0 items-center gap-1 truncate text-xs text-content-muted">
                          {vaultKey ? (
                            <span className="truncate">
                              {itemEmail || t('business.itemDetail.noEmail')}
                            </span>
                          ) : (
                            <>
                              <LockKeyhole className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {t('business.itemDetail.vaultLockedLabel')}
                              </span>
                            </>
                          )}
                        </p>
                        <p className="truncate text-xs text-content-muted">
                          {item.platform}
                          {item.supplier ? ` · ${item.supplier}` : ''}
                        </p>
                      </button>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <p className="text-[11px] text-content-muted">
                        {t('business.form.buyPrice')}
                      </p>
                      <p className="font-semibold tabular-nums text-content">
                        {money.format(item.buyPriceMinor, item.currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-content-muted">
                        {t('business.form.plannedPrice')}
                      </p>
                      <p className="font-semibold tabular-nums text-content">
                        {money.format(item.plannedSellPriceMinor, item.currency)}
                      </p>
                    </div>
                  </div>
                  {expiry && (
                    <p className="mt-2 text-xs font-semibold text-warning-700 dark:text-warning-300">
                      {t(`business.alerts.${expiry === 'expired' ? 'expired' : 'soon'}`, {
                        date: money.formatDate(`${item.expiryDate}T12:00:00`, {
                          dateStyle: 'medium',
                        }),
                        days: EXPIRY_ALERT_DAYS,
                      })}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line pt-2">
                    <Button variant="ghost" size="sm" onClick={() => setDetailItemId(item.id)}>
                      {t('business.items.view')}
                    </Button>
                    {!sale && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditor({ open: true, id: item.id })}
                      >
                        {t('business.items.edit')}
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => void duplicateItem(item)}>
                      {t('business.items.duplicate')}
                    </Button>
                    {(item.status === 'in_stock' || item.status === 'reserved') && !sale && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSaleEditor({ itemId: item.id })}
                      >
                        {t('business.items.markSold')}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(sale)}
                      onClick={() => setDeleteItemTarget(item)}
                    >
                      {t('common.delete')}
                    </Button>
                  </div>
                </div>
              </PlanningItem>
            );
          })}
        </PlanningCollection>
      </div>
    );
  };

  const renderSales = () => {
    if (data === undefined) return null;
    if (filteredSales.length === 0) {
      const salesFiltersActive =
        saleSearch.trim() !== '' ||
        salePlatformFilter !== 'all' ||
        paymentFilter !== 'all' ||
        saleFromDate !== '' ||
        saleToDate !== '';
      return salesFiltersActive ? (
        <EmptyState
          icon={ShoppingCart}
          title={t('business.filters.emptyTitle')}
          description={t('business.filters.emptyDescription')}
          action={
            <Button variant="secondary" onClick={resetSaleFilters}>
              {t('business.filters.reset')}
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={ShoppingCart}
          title={t('business.sales.emptyTitle')}
          description={t('business.sales.emptyDescription')}
          action={
            <Button onClick={() => setTab('inventory')}>{t('business.sales.goToInventory')}</Button>
          }
        />
      );
    }
    return (
      <div className="space-y-3">
        <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-card md:block">
          <table className="w-full min-w-0 text-left text-sm">
            <thead className="bg-surface-muted/70 text-[11px] uppercase tracking-wide text-content-subtle">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t('business.saleForm.soldAt')}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t('business.table.sale')}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  {t('business.saleForm.salePrice')}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  {t('business.saleForm.profit')}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t('business.saleForm.paymentStatus')}
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  {t('business.saleForm.warrantyEnd')}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                  {t('business.table.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredSales.map((sale) => {
                const item = itemById.get(sale.businessItemId);
                const adjustments = adjustmentsBySale.get(sale.id) ?? [];
                const debtPaid = debtPaidBySale.get(sale.id) ?? 0;
                const status = getSaleDisplayPaymentStatus(sale, debtPaid);
                const outstanding = getSaleOutstandingMinor(sale, debtPaid);
                const warranty = getWarrantyAlert(sale, today);
                return (
                  <tr key={sale.id} className="transition-colors hover:bg-surface-muted/40">
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-content-muted">
                      {money.formatDate(sale.soldAt, { dateStyle: 'medium' })}
                    </td>
                    <td className="max-w-[16rem] px-3 py-3">
                      <button
                        type="button"
                        className="min-w-0 text-left"
                        onClick={() => setDetailSaleId(sale.id)}
                      >
                        <span className="block truncate font-semibold text-content hover:text-brand-700 dark:hover:text-brand-300">
                          {item?.name ?? t('business.sales.unknownItem')}
                        </span>
                        <span className="block truncate text-xs text-content-muted">
                          {sale.buyerName}
                          {sale.buyerContact ? ` · ${sale.buyerContact}` : ''}
                          {item ? ` · ${item.platform}` : ''}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-content">
                      {money.format(sale.salePriceMinor, sale.currency)}
                      {outstanding > 0 && (
                        <span className="block text-[11px] font-semibold text-warning-700 dark:text-warning-300">
                          −{money.format(outstanding, sale.currency)}
                        </span>
                      )}
                    </td>
                    <td
                      className={cn(
                        'px-3 py-3 text-right font-semibold tabular-nums',
                        getSaleProfitMinor(sale, adjustments) >= 0
                          ? 'text-income-700 dark:text-income-300'
                          : 'text-expense-700 dark:text-expense-300',
                      )}
                    >
                      {money.format(getSaleProfitMinor(sale, adjustments), sale.currency)}
                    </td>
                    <td className="px-3 py-3">
                      <PaymentBadge status={status} />
                    </td>
                    <td className="px-3 py-3">
                      {sale.warrantyEndDate ? (
                        <Badge
                          variant={
                            warranty === 'expired' ? 'danger' : warranty ? 'warning' : 'neutral'
                          }
                          size="sm"
                        >
                          {money.formatDate(`${sale.warrantyEndDate}T12:00:00`, {
                            dateStyle: 'medium',
                          })}
                        </Badge>
                      ) : (
                        <span className="text-xs text-content-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t('business.items.view')}
                          aria-label={t('business.items.view')}
                          onClick={() => setDetailSaleId(sale.id)}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {item && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('business.sales.edit')}
                            aria-label={t('business.sales.edit')}
                            onClick={() => setSaleEditor({ itemId: item.id, saleId: sale.id })}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t('common.delete')}
                          aria-label={t('common.delete')}
                          onClick={() => setDeleteSaleTarget(sale)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <PlanningCollection label={t('business.tabs.sales')} className="grid gap-3 md:hidden">
          {filteredSales.map((sale, index) => {
            const item = itemById.get(sale.businessItemId);
            const adjustments = adjustmentsBySale.get(sale.id) ?? [];
            const debtPaid = debtPaidBySale.get(sale.id) ?? 0;
            const status = getSaleDisplayPaymentStatus(sale, debtPaid);
            const outstanding = getSaleOutstandingMinor(sale, debtPaid);
            return (
              <PlanningItem key={sale.id} itemKey={sale.id} index={index}>
                <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      className="min-w-0 text-left"
                      onClick={() => setDetailSaleId(sale.id)}
                    >
                      <p className="truncate font-semibold text-content">
                        {item?.name ?? t('business.sales.unknownItem')}
                      </p>
                      <p className="truncate text-xs text-content-muted">
                        {sale.buyerName}
                        {sale.buyerContact ? ` · ${sale.buyerContact}` : ''}
                      </p>
                    </button>
                    <PaymentBadge status={status} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <p className="text-[11px] text-content-muted">
                        {t('business.saleForm.salePrice')}
                      </p>
                      <p className="font-semibold tabular-nums text-content">
                        {money.format(sale.salePriceMinor, sale.currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-content-muted">
                        {t('business.saleForm.profit')}
                      </p>
                      <p className="font-semibold tabular-nums text-income-700 dark:text-income-300">
                        {money.format(getSaleProfitMinor(sale, adjustments), sale.currency)}
                      </p>
                    </div>
                  </div>
                  {outstanding > 0 && (
                    <p className="mt-2 text-xs font-semibold text-warning-700 dark:text-warning-300">
                      {t('business.saleDetail.outstanding', {
                        amount: money.format(outstanding, sale.currency),
                      })}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line pt-2">
                    <Button variant="ghost" size="sm" onClick={() => setDetailSaleId(sale.id)}>
                      {t('business.items.view')}
                    </Button>
                    {item && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSaleEditor({ itemId: item.id, saleId: sale.id })}
                      >
                        {t('business.sales.edit')}
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => setDeleteSaleTarget(sale)}>
                      {t('common.delete')}
                    </Button>
                  </div>
                </div>
              </PlanningItem>
            );
          })}
        </PlanningCollection>
      </div>
    );
  };

  const renderOverview = () => {
    if (data === undefined) return null;
    return (
      <div className="space-y-5">
        <StatGrid label={t('business.summary.title')}>
          <StatCard
            label={t('business.summary.capital')}
            icon={Wallet}
            tone="brand"
            value={
              summary.capital.missing ? (
                '—'
              ) : (
                <Money amountMinor={summary.capital.hasData ? summary.capital.total : 0} />
              )
            }
            hint={t('business.summary.capitalHint')}
          />
          <StatCard
            label={t('business.summary.revenue')}
            icon={TrendingUp}
            tone="income"
            value={
              summary.revenue.missing ? (
                '—'
              ) : (
                <Money amountMinor={summary.revenue.hasData ? summary.revenue.total : 0} />
              )
            }
            hint={t('business.summary.revenueHint')}
          />
          <StatCard
            label={t('business.summary.profit')}
            icon={Percent}
            tone="emerald"
            value={
              summary.realizedProfit.missing ? (
                '—'
              ) : (
                <Money amountMinor={summary.realizedProfit.total} />
              )
            }
            hint={t('business.summary.profitHint')}
            info={t('business.summary.profitInfo')}
          />
          <StatCard
            label={t('business.summary.margin')}
            icon={Percent}
            tone="neutral"
            value={summary.margin == null ? '—' : `${summary.margin.toFixed(1)}%`}
            hint={t('business.summary.marginHint')}
            info={t('business.summary.marginInfo')}
          />
          <StatCard
            label={t('business.summary.inStock')}
            icon={Package}
            tone="neutral"
            value={String(summary.inStockCount)}
            hint={t('business.summary.inStockHint')}
          />
          <StatCard
            label={t('business.summary.sold')}
            icon={PackageCheck}
            tone="income"
            value={String(summary.soldCount)}
            hint={t('business.summary.soldHint')}
          />
          <StatCard
            label={t('business.summary.pending')}
            icon={CalendarClock}
            tone="warning"
            alert={summary.pendingCount > 0}
            value={summary.pending.missing ? '—' : <Money amountMinor={summary.pending.total} />}
            hint={t('business.summary.pendingHint', { count: summary.pendingCount })}
          />
          <StatCard
            label={t('business.summary.alerts')}
            icon={TriangleAlert}
            tone={alerts.length > 0 ? 'danger' : 'neutral'}
            alert={alerts.length > 0}
            value={String(alerts.length)}
            hint={t('business.summary.alertsHint')}
            info={t('business.summary.alertsInfo')}
          />
        </StatGrid>

        {alerts.length > 0 && (
          <section
            aria-label={t('business.alerts.title')}
            className="rounded-2xl border border-warning-200 bg-warning-50/60 p-4 dark:border-warning-500/25 dark:bg-warning-500/10"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold text-warning-900 dark:text-warning-200">
                <TriangleAlert className="h-4 w-4" aria-hidden="true" />
                {t('business.alerts.title')}
              </p>
              <Badge variant="warning" size="sm">
                {alerts.length}
              </Badge>
            </div>
            <ul className="mt-3 space-y-2">
              {alerts.map((alert) => (
                <li key={alert.key}>
                  <button
                    type="button"
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-surface/80 px-3 py-2 text-left text-sm transition-colors hover:bg-surface dark:bg-surface/40"
                    onClick={() =>
                      alert.saleId ? setDetailSaleId(alert.saleId) : setDetailItemId(alert.itemId)
                    }
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-content">
                        {alert.title}
                      </span>
                      <span className="block truncate text-xs text-content-muted">
                        {alert.subtitle}
                      </span>
                    </span>
                    <Badge variant={alert.level === 'expired' ? 'danger' : 'warning'} size="sm">
                      {t(`business.alerts.${alert.level}Badge`, {
                        days: alert.kind === 'expiry' ? EXPIRY_ALERT_DAYS : WARRANTY_ALERT_DAYS,
                      })}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid gap-3 lg:grid-cols-2">
          <ChartCard
            title={t('business.charts.monthlyTitle')}
            hint={t('business.charts.monthlyHint')}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#cbd5e1"
                  strokeOpacity={0.4}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(value: number) => compactNumber(value)}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <RechartsTooltip
                  formatter={(value) => money.format(Number(value), money.displayCurrency)}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Line
                  type="monotone"
                  dataKey="profit"
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title={t('business.charts.platformTitle')}
            hint={t('business.charts.platformHint')}
          >
            {platformData.length === 0 ? (
              <p className="flex h-full items-center justify-center text-sm text-content-muted">
                {t('business.charts.empty')}
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={platformData}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#cbd5e1"
                    strokeOpacity={0.4}
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    tickFormatter={(value: number) => compactNumber(value)}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="platform"
                    width={96}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    formatter={(value) => money.format(Number(value), money.displayCurrency)}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                  />
                  <Bar dataKey="revenue" fill="#10b981" radius={[0, 6, 6, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          <ChartCard
            title={t('business.charts.bestSellerTitle')}
            hint={t('business.charts.bestSellerHint')}
          >
            {bestSellerData.length === 0 ? (
              <p className="flex h-full items-center justify-center text-sm text-content-muted">
                {t('business.charts.empty')}
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={bestSellerData}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#cbd5e1"
                    strokeOpacity={0.4}
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    formatter={(value) => t('business.charts.unitsSold', { count: Number(value) })}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                  />
                  <Bar dataKey="units" fill="#8b5cf6" radius={[0, 6, 6, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
            <p className="font-semibold text-content">{t('business.charts.recentTitle')}</p>
            <p className="text-xs text-content-muted">{t('business.charts.recentHint')}</p>
            {filteredSales.length === 0 ? (
              <p className="mt-6 text-sm text-content-muted">{t('business.charts.empty')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {[...filteredSales].slice(0, 5).map((sale) => {
                  const item = itemById.get(sale.businessItemId);
                  return (
                    <li key={sale.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-2 py-2 text-left text-sm"
                        onClick={() => setDetailSaleId(sale.id)}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-content">
                            {item?.name ?? t('business.sales.unknownItem')}
                          </span>
                          <span className="block truncate text-xs text-content-muted">
                            {sale.buyerName} ·{' '}
                            {money.formatDate(sale.soldAt, { dateStyle: 'medium' })}
                          </span>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-content">
                          {money.format(sale.salePriceMinor, sale.currency)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    );
  };

  return (
    <>
      <PlanningShell
        title={t('business.title')}
        description={t('business.description')}
        eyebrow={t('business.eyebrow')}
        actions={
          <>
            <Button
              variant="secondary"
              leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
              onClick={() =>
                exportItems(
                  selectedIds.length > 0
                    ? (data?.items ?? []).filter((item) => selectedIds.includes(item.id))
                    : filteredItems,
                )
              }
            >
              {t('business.export.items')}
            </Button>
            <Button
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setEditor({ open: true })}
            >
              {t('business.add')}
            </Button>
          </>
        }
      >
        {data === undefined ? (
          <PlanningLoading label={t('common.loading')} />
        ) : (
          <div className="space-y-5">
            <VaultPanel meta={data.vaultMeta} credentialCount={data.credentials.length} />

            <Tabs<BusinessTab>
              value={tab}
              onChange={setTab}
              aria-label={t('business.title')}
              items={[
                {
                  value: 'overview',
                  label: t('business.tabs.overview'),
                  icon: TrendingUp,
                  content: renderOverview(),
                },
                {
                  value: 'inventory',
                  label: `${t('business.tabs.inventory')} (${data.items.length})`,
                  icon: Package,
                  content: (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-line bg-surface p-3 shadow-card">
                        <div className="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
                          <SearchInput
                            label={t('common.search')}
                            placeholder={t('business.filters.searchPlaceholder')}
                            value={search}
                            onChange={(event) => setSearch(event.currentTarget.value)}
                          />
                          <Select
                            id="business-platform-filter"
                            label={t('business.filters.platform')}
                            value={platformFilter}
                            onChange={(event) => setPlatformFilter(event.currentTarget.value)}
                            options={[
                              { value: 'all', label: t('business.filters.allPlatforms') },
                              ...platformOptions.map((platform) => ({
                                value: platform,
                                label: platform,
                              })),
                            ]}
                          />
                          <Select
                            id="business-status-filter"
                            label={t('business.form.status')}
                            value={statusFilter}
                            onChange={(event) =>
                              setStatusFilter(event.currentTarget.value as StatusFilter)
                            }
                            options={[
                              { value: 'all', label: t('business.filters.allStatuses') },
                              ...(
                                ['in_stock', 'reserved', 'sold', 'expired', 'refunded'] as const
                              ).map((status) => ({
                                value: status,
                                label: t(`business.status.${status}`),
                              })),
                            ]}
                          />
                          <Button
                            variant="secondary"
                            onClick={resetInventoryFilters}
                            disabled={!filtersActive}
                          >
                            {t('business.filters.reset')}
                          </Button>
                        </div>
                        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
                          <Select
                            label={t('business.form.supplier')}
                            value={supplierFilter}
                            onChange={(event) => setSupplierFilter(event.currentTarget.value)}
                            options={[
                              { value: 'all', label: t('business.filters.allSuppliers') },
                              ...supplierOptions.map((supplier) => ({
                                value: supplier,
                                label: supplier,
                              })),
                            ]}
                          />
                          <label className="text-sm font-semibold text-content">
                            <span className="mb-1.5 block">{t('business.filters.from')}</span>
                            <input
                              type="date"
                              value={fromDate}
                              onChange={(event) => setFromDate(event.currentTarget.value)}
                              className="h-11 w-full rounded-control border border-line bg-surface px-3 text-sm text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                            />
                          </label>
                          <label className="text-sm font-semibold text-content">
                            <span className="mb-1.5 block">{t('business.filters.to')}</span>
                            <input
                              type="date"
                              value={toDate}
                              onChange={(event) => setToDate(event.currentTarget.value)}
                              className="h-11 w-full rounded-control border border-line bg-surface px-3 text-sm text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                            />
                          </label>
                          <Button
                            variant="secondary"
                            onClick={() => exportItems(filteredItems)}
                            leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                          >
                            {t('business.export.csv')}
                          </Button>
                        </div>
                      </div>

                      {selectedIds.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 dark:border-brand-500/25 dark:bg-brand-500/10">
                          <p className="text-sm font-semibold text-brand-800 dark:text-brand-200">
                            {t('business.bulk.selected', { count: selectedIds.length })}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              leftIcon={<ShoppingCart className="h-4 w-4" aria-hidden="true" />}
                              disabled={selectedSellable.length === 0}
                              onClick={() => setBulkOpen(true)}
                            >
                              {t('business.bulk.markSold')}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                              onClick={() =>
                                exportItems(
                                  (data.items ?? []).filter((item) =>
                                    selectedIds.includes(item.id),
                                  ),
                                )
                              }
                            >
                              {t('business.export.csv')}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                              onClick={() => setBulkDeleteOpen(true)}
                            >
                              {t('common.delete')}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
                              {t('business.bulk.clear')}
                            </Button>
                          </div>
                        </div>
                      )}

                      {renderInventory()}
                    </div>
                  ),
                },
                {
                  value: 'sales',
                  label: `${t('business.tabs.sales')} (${data.sales.length})`,
                  icon: ShoppingCart,
                  content: (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-line bg-surface p-3 shadow-card">
                        <div className="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
                          <SearchInput
                            label={t('common.search')}
                            placeholder={t('business.filters.saleSearchPlaceholder')}
                            value={saleSearch}
                            onChange={(event) => setSaleSearch(event.currentTarget.value)}
                          />
                          <Select
                            id="business-sale-platform"
                            label={t('business.filters.platform')}
                            value={salePlatformFilter}
                            onChange={(event) => setSalePlatformFilter(event.currentTarget.value)}
                            options={[
                              { value: 'all', label: t('business.filters.allPlatforms') },
                              ...platformOptions.map((platform) => ({
                                value: platform,
                                label: platform,
                              })),
                            ]}
                          />
                          <Select
                            id="business-payment-filter"
                            label={t('business.saleForm.paymentStatus')}
                            value={paymentFilter}
                            onChange={(event) =>
                              setPaymentFilter(event.currentTarget.value as PaymentFilter)
                            }
                            options={[
                              { value: 'all', label: t('business.filters.allPayments') },
                              ...(['paid', 'partial', 'pending'] as const).map((status) => ({
                                value: status,
                                label: t(`business.paymentStatus.${status}`),
                              })),
                            ]}
                          />
                          <Button
                            variant="secondary"
                            onClick={resetSaleFilters}
                            disabled={
                              !saleSearch.trim() &&
                              salePlatformFilter === 'all' &&
                              paymentFilter === 'all' &&
                              !saleFromDate &&
                              !saleToDate
                            }
                          >
                            {t('business.filters.reset')}
                          </Button>
                        </div>
                        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
                          <label className="text-sm font-semibold text-content">
                            <span className="mb-1.5 block">{t('business.filters.from')}</span>
                            <input
                              type="date"
                              value={saleFromDate}
                              onChange={(event) => setSaleFromDate(event.currentTarget.value)}
                              className="h-11 w-full rounded-control border border-line bg-surface px-3 text-sm text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                            />
                          </label>
                          <label className="text-sm font-semibold text-content">
                            <span className="mb-1.5 block">{t('business.filters.to')}</span>
                            <input
                              type="date"
                              value={saleToDate}
                              onChange={(event) => setSaleToDate(event.currentTarget.value)}
                              className="h-11 w-full rounded-control border border-line bg-surface px-3 text-sm text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                            />
                          </label>
                          <Button
                            variant="secondary"
                            onClick={() => exportSales(filteredSales)}
                            leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                          >
                            {t('business.export.csv')}
                          </Button>
                        </div>
                      </div>
                      {renderSales()}
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}
      </PlanningShell>

      {data !== undefined && editor.open && (
        <ItemForm
          key={editingItem?.id ?? 'new'}
          open
          platformSuggestions={platformOptions}
          wallets={data.wallets}
          walletBalances={calculateWalletBalances(data.wallets, data.transactions)}
          defaultWalletId={
            [...data.items]
              .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
              .find((item) => item.buyWalletId)?.buyWalletId ??
            data.wallets.find((wallet) => !wallet.isArchived)?.id ??
            ''
          }
          {...(editingItem ? { existing: editingItem } : {})}
          {...(editingItem ? { hasSale: saleByItemId.has(editingItem.id) } : {})}
          onClose={() => setEditor({ open: false })}
        />
      )}

      {saleEditor && saleItem && (
        <SaleForm
          key={`${saleItem.id}:${editingSale?.id ?? 'new'}`}
          open
          item={saleItem}
          {...(editingSale ? { existing: editingSale } : {})}
          wallets={data?.wallets ?? []}
          onClose={() => setSaleEditor(undefined)}
        />
      )}

      {detailItem && (
        <ItemDetail
          key={detailItem.id}
          open
          item={detailItem}
          {...(detailItemSale ? { sale: detailItemSale } : {})}
          adjustments={detailItemSale ? (adjustmentsBySale.get(detailItemSale.id) ?? []) : []}
          debtPaidMinor={detailItemSale ? (debtPaidBySale.get(detailItemSale.id) ?? 0) : 0}
          today={today}
          onClose={() => setDetailItemId(undefined)}
          onEdit={() => {
            setDetailItemId(undefined);
            setEditor({ open: true, id: detailItem.id });
          }}
          onSell={() => {
            setDetailItemId(undefined);
            setSaleEditor({ itemId: detailItem.id });
          }}
          onOpenSale={() => {
            if (!detailItemSale) return;
            setDetailItemId(undefined);
            setDetailSaleId(detailItemSale.id);
          }}
          onDuplicate={() => {
            setDetailItemId(undefined);
            void duplicateItem(detailItem);
          }}
          onDelete={() => {
            setDetailItemId(undefined);
            setDeleteItemTarget(detailItem);
          }}
        />
      )}

      {detailSale && detailSaleItem && (
        <SaleDetail
          key={detailSale.id}
          open
          sale={detailSale}
          item={detailSaleItem}
          adjustments={adjustmentsBySale.get(detailSale.id) ?? []}
          wallets={data?.wallets ?? []}
          debtPaidMinor={debtPaidBySale.get(detailSale.id) ?? 0}
          today={today}
          onClose={() => setDetailSaleId(undefined)}
          onEdit={() => {
            setDetailSaleId(undefined);
            setSaleEditor({ itemId: detailSaleItem.id, saleId: detailSale.id });
          }}
          onDelete={() => {
            setDetailSaleId(undefined);
            setDeleteSaleTarget(detailSale);
          }}
          onOpenDebts={() => navigate('/debts')}
        />
      )}

      {bulkOpen && (
        <BulkSaleDialog
          open
          items={selectedSellable}
          wallets={data?.wallets ?? []}
          onClose={() => {
            setBulkOpen(false);
            setSelectedIds([]);
          }}
        />
      )}

      <ConfirmDialog
        open={deleteItemTarget !== undefined}
        onClose={() => setDeleteItemTarget(undefined)}
        onConfirm={() => void confirmDeleteItem()}
        title={t('business.items.deleteTitle')}
        description={t('business.items.deleteDescription', { name: deleteItemTarget?.name ?? '' })}
        confirmLabel={t('common.delete')}
        loading={deleting}
      />

      <ConfirmDialog
        open={deleteSaleTarget !== undefined}
        onClose={() => setDeleteSaleTarget(undefined)}
        onConfirm={() => void confirmDeleteSale()}
        title={t('business.sales.deleteTitle')}
        description={t('business.sales.deleteDescription')}
        confirmLabel={t('common.delete')}
        loading={deleting}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={() => void confirmBulkDelete()}
        title={t('business.bulk.deleteTitle')}
        description={t('business.bulk.deleteDescription', { count: selectedIds.length })}
        confirmLabel={t('common.delete')}
        loading={deleting}
      />
    </>
  );
}
