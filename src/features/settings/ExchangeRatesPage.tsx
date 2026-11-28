import { ArrowLeft, Check, CloudOff, DownloadCloud, Info, RefreshCw, Save } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { CurrencySelect } from '@/components/ui/PreferenceSelectors';
import { Input } from '@/components/ui/Input';
import { Money } from '@/components/ui/Money';
import { useMoney } from '@/hooks/useMoney';
import { usePreferences } from '@/hooks/usePreferences';
import { currencyDefinitions, getCurrencyFractionDigits } from '@/lib/currency';
import {
  ExchangeRateError,
  fetchLatestExchangeRates,
  updateManualRate,
} from '@/lib/exchange-rates';
import { useAuthStore } from '@/store/authStore';
import type { CurrencyCode, ExchangeRateRecord } from '@/types';

function sourceVariant(source: ExchangeRateRecord['source']) {
  if (source === 'api') return 'success' as const;
  if (source === 'manual') return 'primary' as const;
  return 'warning' as const;
}

function parseLocalizedRate(value: string, intlLocale: string): number {
  const decimalSeparator = intlLocale.startsWith('id') ? ',' : '.';
  const groupSeparator = decimalSeparator === ',' ? '.' : ',';
  const parts = value.trim().split(decimalSeparator);
  if (parts.length > 2) return Number.NaN;
  const integer = parts[0]?.split(groupSeparator).join('') ?? '';
  const fraction = parts[1] ?? '';
  if (!/^\d*$/.test(integer) || !/^\d*$/.test(fraction) || (!integer && !fraction)) {
    return Number.NaN;
  }
  return Number(`${integer || '0'}.${fraction || '0'}`);
}

export default function ExchangeRatesPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  const { saveBaseCurrency, saveDisplayCurrency } = usePreferences();
  const {
    baseCurrency,
    displayCurrency,
    rateRecords,
    ratesLoading,
    rateError,
    intlLocale,
    formatDate,
    formatNumber,
    formatRate,
    refreshRates,
  } = useMoney();
  const [draftState, setDraftState] = useState<{
    baseCurrency: CurrencyCode;
    values: Record<string, string>;
  }>({ baseCurrency, values: {} });
  const drafts = draftState.baseCurrency === baseCurrency ? draftState.values : {};
  const [savingRate, setSavingRate] = useState<CurrencyCode | null>(null);
  const [fetching, setFetching] = useState(false);
  const [savingCurrency, setSavingCurrency] = useState<'base' | 'display' | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  const records = useMemo(() => {
    const order = new Map<string, number>(
      currencyDefinitions.map((currency, index) => [currency.code, index]),
    );
    return rateRecords
      .filter((record) => record.quoteCurrency !== baseCurrency)
      .sort(
        (left, right) =>
          (order.get(left.quoteCurrency) ?? 0) - (order.get(right.quoteCurrency) ?? 0),
      );
  }, [baseCurrency, rateRecords]);

  const lastFetchedAt = useMemo(
    () =>
      rateRecords
        .map((record) => record.fetchedAt)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1),
    [rateRecords],
  );
  const hasStarterRates = rateRecords.some((record) => record.source === 'starter');

  const saveRate = async (quoteCurrency: CurrencyCode) => {
    if (!user) return;
    const record = records.find((item) => item.quoteCurrency === quoteCurrency);
    const rate = parseLocalizedRate(
      drafts[quoteCurrency] ?? (record ? formatRate(record.rate) : ''),
      intlLocale,
    );
    setSavingRate(quoteCurrency);
    try {
      await updateManualRate({ userId: user.id, baseCurrency, quoteCurrency, rate });
      await refreshRates();
      setDraftState((current) => {
        const values = { ...current.values };
        delete values[quoteCurrency];
        return { baseCurrency, values };
      });
      toast.success(t('exchangeRates.rateSaved'));
    } catch (error) {
      toast.error(
        t(
          error instanceof ExchangeRateError && error.code === 'invalid_rate'
            ? 'exchangeRates.invalidRate'
            : 'settings.saveFailed',
        ),
      );
    } finally {
      setSavingRate(null);
    }
  };

  const fetchLatest = async () => {
    if (!user) return;
    setFetching(true);
    try {
      await fetchLatestExchangeRates({ userId: user.id, baseCurrency });
      await refreshRates();
      setDraftState({ baseCurrency, values: {} });
      toast.success(t('exchangeRates.fetchSuccess'));
    } catch (error) {
      const key =
        error instanceof ExchangeRateError && error.code === 'offline'
          ? 'exchangeRates.offlineMessage'
          : 'exchangeRates.fetchFailed';
      toast.error(t(key));
    } finally {
      setFetching(false);
    }
  };

  const saveCurrency = async (kind: 'base' | 'display', currency: CurrencyCode) => {
    setSavingCurrency(kind);
    try {
      await (kind === 'base' ? saveBaseCurrency(currency) : saveDisplayCurrency(currency));
      toast.success(t('settings.saved'));
    } catch {
      toast.error(t('settings.saveFailed'));
    } finally {
      setSavingCurrency(null);
    }
  };

  if (!user || !settings) return null;

  return (
    <div
      className={
        embedded
          ? 'grid min-w-0 gap-6'
          : 'mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10'
      }
    >
      {!embedded && (
        <Button
          variant="ghost"
          size="sm"
          className="mb-5 -ml-2"
          leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          onClick={() => navigate('/settings')}
        >
          {t('settings.backToSettings')}
        </Button>
      )}
      {!embedded && (
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
            {t('settings.currency')}
          </p>
          <h1 className="mt-2 text-title text-content">{t('exchangeRates.title')}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
            {t('exchangeRates.description')}
          </p>
        </header>
      )}

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('exchangeRates.preferences')}</CardTitle>
            <CardDescription>{t('exchangeRates.preferencesDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <CurrencySelect
              id="exchange-base-currency"
              label={t('settings.baseCurrency')}
              hint={t('settings.baseCurrencyHint')}
              value={baseCurrency}
              disabled={savingCurrency != null}
              onValueChange={(currency) => void saveCurrency('base', currency)}
            />
            <CurrencySelect
              id="exchange-display-currency"
              label={t('settings.displayCurrency')}
              hint={t('settings.displayCurrencyHint')}
              value={displayCurrency}
              disabled={savingCurrency != null}
              onValueChange={(currency) => void saveCurrency('display', currency)}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-muted/60 p-4 sm:col-span-2">
              <p className="text-sm text-content-muted">
                {t('exchangeRates.conversionPreview', {
                  amount: formatNumber(1000, 0),
                  currency: baseCurrency,
                })}
              </p>
              <Money
                amountMinor={1000 * 10 ** getCurrencyFractionDigits(baseCurrency)}
                currency={baseCurrency}
                className="text-lg font-bold tabular-nums text-content"
              />
            </div>
          </CardContent>
        </Card>

        {!online && (
          <div
            className="flex gap-3 rounded-2xl border border-warning-200 bg-warning-50 p-4 text-warning-900 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-200"
            role="status"
          >
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">{t('exchangeRates.offlineTitle')}</p>
              <p className="mt-1 text-xs leading-relaxed">{t('exchangeRates.offlineMessage')}</p>
            </div>
          </div>
        )}

        {hasStarterRates && (
          <div className="flex gap-3 rounded-2xl border border-info-200 bg-info-50 p-4 text-info-900 dark:border-info-500/30 dark:bg-info-500/10 dark:text-info-200">
            <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-xs leading-relaxed">{t('exchangeRates.starterNotice')}</p>
          </div>
        )}

        {rateError && (
          <div
            className="rounded-2xl border border-expense-200 bg-expense-50 p-4 text-sm text-expense-800 dark:border-expense-500/30 dark:bg-expense-500/10 dark:text-expense-200"
            role="alert"
          >
            {t('exchangeRates.loadFailed')}
          </div>
        )}

        <Card>
          <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle>{t('exchangeRates.manualRates')}</CardTitle>
              <CardDescription>{t('exchangeRates.manualRatesDescription')}</CardDescription>
            </div>
            <Button
              variant="secondary"
              loading={fetching}
              disabled={!online || ratesLoading}
              leftIcon={<DownloadCloud className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void fetchLatest()}
              className="w-full sm:w-auto"
            >
              {t('exchangeRates.fetchLatest')}
            </Button>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-content-muted">
              <p>{t('exchangeRates.rateMeaning', { base: baseCurrency })}</p>
              {lastFetchedAt && (
                <p className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-income-500" aria-hidden="true" />
                  {t('exchangeRates.lastUpdated', {
                    date: formatDate(lastFetchedAt, { dateStyle: 'medium', timeStyle: 'short' }),
                  })}
                </p>
              )}
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
              {records.map((record) => {
                const definition = currencyDefinitions.find(
                  (currency) => currency.code === record.quoteCurrency,
                );
                return (
                  <div
                    key={record.id}
                    className="flex flex-wrap items-center gap-3 p-3 sm:grid sm:grid-cols-[minmax(7rem,0.8fr)_minmax(8rem,1fr)_6rem_auto] sm:gap-4 sm:p-4"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span aria-hidden="true">{definition?.flag}</span>
                      <span className="truncate text-sm font-semibold text-content">
                        {record.quoteCurrency}
                      </span>
                    </div>
                    <Input
                      aria-label={t('exchangeRates.rateFor', { currency: record.quoteCurrency })}
                      inputMode="decimal"
                      value={drafts[record.quoteCurrency] ?? formatRate(record.rate)}
                      onChange={(event) =>
                        setDraftState({
                          baseCurrency,
                          values: {
                            ...drafts,
                            [record.quoteCurrency]: event.target.value,
                          },
                        })
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void saveRate(record.quoteCurrency);
                      }}
                      className="order-3 w-full min-w-0 sm:order-none sm:col-start-2"
                    />
                    <div className="order-2 sm:order-none sm:col-start-3">
                      <Badge variant={sourceVariant(record.source)} size="sm">
                        {t(`exchangeRates.sources.${record.source}`)}
                      </Badge>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="order-2 ml-auto sm:order-none sm:col-start-4 sm:ml-0"
                      loading={savingRate === record.quoteCurrency}
                      aria-label={t('exchangeRates.saveRate', { currency: record.quoteCurrency })}
                      title={t('exchangeRates.saveRate', { currency: record.quoteCurrency })}
                      onClick={() => void saveRate(record.quoteCurrency)}
                    >
                      {savingRate !== record.quoteCurrency && (
                        <Save className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                    <p className="order-4 w-full text-[11px] text-content-muted sm:hidden">
                      {t(`exchangeRates.sources.${record.source}`)} · {formatRate(record.rate)}
                    </p>
                  </div>
                );
              })}
            </div>
            {ratesLoading && records.length === 0 && (
              <p className="py-8 text-center text-sm text-content-muted" role="status">
                {t('common.loading')}
              </p>
            )}
          </CardContent>
        </Card>

        <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-muted/60 p-4 text-xs leading-relaxed text-content-muted">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{t('exchangeRates.historyNote')}</p>
        </div>
      </div>
    </div>
  );
}
