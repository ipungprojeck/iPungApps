import { zodResolver } from '@hookform/resolvers/zod';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useMemo, useState, type ChangeEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { db } from '@/db';
import {
  buildTransactionExportRows,
  CsvParseError,
  downloadTransactionsCsv,
  downloadTransactionsXlsx,
  parseCsv,
  prepareMappedTransactions,
  type DataPortabilityErrorCode,
  type PreparedTransaction,
  type TransactionImportMapping,
} from '@/lib/data-portability';
import { useAuthStore } from '@/store/authStore';
import type { Category, Transaction, Wallet } from '@/types';

export interface DataPortabilityPageProps {
  onImport: (records: PreparedTransaction[]) => void | Promise<unknown>;
  /** Renders inside Settings > Data: drops the page shell and hero header. */
  embedded?: boolean;
}

interface PortabilityData {
  transactions: Transaction[];
  wallets: Wallet[];
  categories: Category[];
}

interface ParsedCsv {
  fileName: string;
  headers: string[];
  rows: string[][];
}

interface Notice {
  key: string;
  values?: Record<string, string | number>;
}

const requiredColumn = z.string().min(1, 'data.validation.columnRequired');
const mappingSchema = z.object({
  date: requiredColumn,
  time: z.string(),
  type: requiredColumn,
  amount: requiredColumn,
  currency: requiredColumn,
  wallet: requiredColumn,
  destinationWallet: z.string(),
  category: requiredColumn,
  note: z.string(),
  tags: z.string(),
  paymentMethod: z.string(),
});

type MappingValues = z.infer<typeof mappingSchema>;

const MAPPING_FIELDS = [
  { key: 'date', required: true },
  { key: 'time', required: false },
  { key: 'type', required: true },
  { key: 'amount', required: true },
  { key: 'currency', required: true },
  { key: 'wallet', required: true },
  { key: 'destinationWallet', required: false },
  { key: 'category', required: true },
  { key: 'note', required: false },
  { key: 'tags', required: false },
  { key: 'paymentMethod', required: false },
] as const satisfies ReadonlyArray<{ key: keyof TransactionImportMapping; required: boolean }>;

const HEADER_ALIASES: Record<keyof TransactionImportMapping, readonly string[]> = {
  date: ['date', 'datetime', 'occurredat', 'tanggal'],
  time: ['time', 'waktu'],
  type: ['type', 'transactiontype', 'jenis'],
  amount: ['amount', 'majoramount', 'jumlah'],
  currency: ['currency', 'matauang'],
  wallet: ['wallet', 'walletname', 'sourcewallet', 'dompet'],
  destinationWallet: ['destinationwallet', 'destinationwalletname', 'todompet', 'dompettujuan'],
  category: ['category', 'categoryname', 'kategori'],
  note: ['note', 'notes', 'catatan'],
  tags: ['tags', 'tag'],
  paymentMethod: ['paymentmethod', 'method', 'metodepembayaran'],
};

const ERROR_TRANSLATION_KEYS: Record<DataPortabilityErrorCode, string> = {
  INVALID_DATE: 'data.errors.INVALID_DATE',
  INVALID_TYPE: 'data.errors.INVALID_TYPE',
  INVALID_AMOUNT: 'data.errors.INVALID_AMOUNT',
  UNSUPPORTED_CURRENCY: 'data.errors.UNSUPPORTED_CURRENCY',
  WALLET_NOT_FOUND: 'data.errors.WALLET_NOT_FOUND',
  AMBIGUOUS_WALLET: 'data.errors.AMBIGUOUS_WALLET',
  CATEGORY_REQUIRED: 'data.errors.CATEGORY_REQUIRED',
  CATEGORY_NOT_FOUND: 'data.errors.CATEGORY_NOT_FOUND',
  AMBIGUOUS_CATEGORY: 'data.errors.AMBIGUOUS_CATEGORY',
  CATEGORY_KIND_MISMATCH: 'data.errors.CATEGORY_KIND_MISMATCH',
  DESTINATION_REQUIRED: 'data.errors.DESTINATION_REQUIRED',
  DESTINATION_NOT_FOUND: 'data.errors.DESTINATION_NOT_FOUND',
  AMBIGUOUS_DESTINATION: 'data.errors.AMBIGUOUS_DESTINATION',
  SAME_WALLET: 'data.errors.SAME_WALLET',
  INVALID_PAYMENT_METHOD: 'data.errors.INVALID_PAYMENT_METHOD',
};

function normalizeHeader(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function defaultMapping(headers: readonly string[]): MappingValues {
  const normalized = headers.map(normalizeHeader);
  const findColumn = (key: keyof TransactionImportMapping) => {
    const index = normalized.findIndex((header) => HEADER_ALIASES[key].includes(header));
    return index >= 0 ? String(index) : '';
  };
  return {
    date: findColumn('date'),
    time: findColumn('time'),
    type: findColumn('type'),
    amount: findColumn('amount'),
    currency: findColumn('currency'),
    wallet: findColumn('wallet'),
    destinationWallet: findColumn('destinationWallet'),
    category: findColumn('category'),
    note: findColumn('note'),
    tags: findColumn('tags'),
    paymentMethod: findColumn('paymentMethod'),
  };
}

function NoticeMessage({ notice }: { notice: Notice }) {
  const { t } = useTranslation();
  return (
    <p
      role={
        notice.key === 'data.import.failed' || notice.key === 'data.export.failed'
          ? 'alert'
          : 'status'
      }
      className="flex items-start gap-2 break-words rounded-2xl bg-surface-muted px-4 py-3 text-sm text-content"
    >
      {notice.key === 'data.import.failed' || notice.key === 'data.export.failed' ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-expense-500" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-income-500" aria-hidden="true" />
      )}
      {t(notice.key, notice.values ?? {})}
    </p>
  );
}

export default function DataPortabilityPage({
  onImport,
  embedded = false,
}: DataPortabilityPageProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;
  const data = useLiveQuery<PortabilityData | undefined>(async () => {
    if (!userId) return undefined;
    const [wallets, categories, transactions] = await Promise.all([
      db.wallets.where('userId').equals(userId).toArray(),
      db.categories.where('userId').equals(userId).toArray(),
      db.transactions.where('userId').equals(userId).toArray(),
    ]);
    return { wallets, categories, transactions };
  }, [userId]);

  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<MappingValues>({
    resolver: zodResolver(mappingSchema),
    defaultValues: defaultMapping([]),
  });
  const mapping = useWatch({ control }) as TransactionImportMapping;

  const exportCount = useMemo(() => {
    if (!userId || !data) return 0;
    return buildTransactionExportRows(userId, data.transactions, data.wallets, data.categories)
      .length;
  }, [data, userId]);

  const mappingComplete = MAPPING_FIELDS.filter((field) => field.required).every((field) =>
    Boolean(mapping[field.key]),
  );
  const preparation = useMemo(() => {
    if (!userId || !data || !parsed || !mappingComplete) return null;
    return prepareMappedTransactions({
      userId,
      rows: parsed.rows,
      mapping,
      wallets: data.wallets,
      categories: data.categories,
      existingTransactions: data.transactions,
    });
  }, [data, mapping, mappingComplete, parsed, userId]);

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setNotice(null);
    setFileError(null);
    try {
      const result = parseCsv(await file.text());
      if (result.length < 2 || result[0]?.length === 0) {
        setParsed(null);
        setFileError('data.emptyFile');
        return;
      }
      const headers = result[0] ?? [];
      setParsed({ fileName: file.name, headers, rows: result.slice(1) });
      reset(defaultMapping(headers));
    } catch (error) {
      setParsed(null);
      setFileError(error instanceof CsvParseError ? 'data.parseError' : 'data.import.fileFailed');
      if (error instanceof CsvParseError) {
        setNotice({ key: 'data.parseError', values: { line: error.line } });
      }
    }
  };

  const exportFile = async (format: 'csv' | 'xlsx') => {
    if (!userId || !data || exportCount === 0) return;
    setExporting(format);
    setNotice(null);
    try {
      const downloaded =
        format === 'csv'
          ? downloadTransactionsCsv(userId, data.transactions, data.wallets, data.categories)
          : await downloadTransactionsXlsx(
              userId,
              data.transactions,
              data.wallets,
              data.categories,
            );
      setNotice({
        key: downloaded ? 'data.export.success' : 'data.downloadUnavailable',
        ...(downloaded ? { values: { count: exportCount } } : {}),
      });
    } catch {
      setNotice({ key: 'data.export.failed' });
    } finally {
      setExporting(null);
    }
  };

  const confirmImport = handleSubmit(async (values) => {
    if (!userId || !data || !parsed) return;
    const result = prepareMappedTransactions({
      userId,
      rows: parsed.rows,
      mapping: values,
      wallets: data.wallets,
      categories: data.categories,
      existingTransactions: data.transactions,
    });
    if (result.records.length === 0) return;
    setNotice(null);
    try {
      await onImport(result.records);
      setNotice({
        key: 'data.import.success',
        values: { count: result.records.length, skipped: result.skippedCount },
      });
    } catch {
      setNotice({ key: 'data.import.failed' });
    }
  });

  if (!userId) return null;
  if (!data) {
    return (
      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-56 rounded-2xl" />
        <Skeleton className="mt-3 h-5 w-full max-w-xl rounded-2xl" />
        <Skeleton className="mt-8 h-64 w-full rounded-2xl" />
      </main>
    );
  }

  const headerOptions = parsed?.headers.map((header, index) => ({
    value: String(index),
    label: header || t('data.import.unnamedColumn', { column: index + 1 }),
  }));

  return (
    <div
      className={
        embedded ? 'min-w-0' : 'mx-auto w-full min-w-0 max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10'
      }
    >
      {!embedded && (
        <header className="mb-8 min-w-0">
          <h1 className="break-words text-title text-content">{t('data.title')}</h1>
          <p className="mt-2 max-w-2xl break-words text-sm leading-relaxed text-content-muted">
            {t('data.description')}
          </p>
        </header>
      )}

      <div className="grid min-w-0 gap-6">
        <Card className="min-w-0">
          <CardHeader>
            <h2 className="text-lg font-semibold tracking-tight text-content">
              {t('data.export.title')}
            </h2>
            <CardDescription>{t('data.export.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="break-words text-sm font-medium text-content">
              {t('data.export.count', { count: exportCount })}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button
                className="w-full sm:w-auto"
                variant="secondary"
                leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                loading={exporting === 'csv'}
                disabled={exportCount === 0 || exporting !== null}
                onClick={() => void exportFile('csv')}
              >
                {t('data.export.csv')}
              </Button>
              <Button
                className="w-full sm:w-auto"
                variant="secondary"
                leftIcon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
                loading={exporting === 'xlsx'}
                disabled={exportCount === 0 || exporting !== null}
                onClick={() => void exportFile('xlsx')}
              >
                {t('data.export.xlsx')}
              </Button>
            </div>
            {exportCount === 0 && (
              <p className="break-words text-sm text-content-muted">{t('data.export.empty')}</p>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <h2 className="text-lg font-semibold tracking-tight text-content">
              {t('data.import.title')}
            </h2>
            <CardDescription>{t('data.import.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="min-w-0 space-y-6" noValidate onSubmit={confirmImport}>
              <Input
                id="data-import-file"
                type="file"
                accept=".csv,text/csv"
                label={t('data.import.file')}
                hint={t('data.import.fileHint')}
                {...(fileError ? { error: t(fileError) } : {})}
                disabled={isSubmitting}
                onChange={(event) => void readFile(event)}
              />

              {parsed && (
                <section className="min-w-0 space-y-4" aria-labelledby="data-source-preview">
                  <div className="min-w-0">
                    <h3 id="data-source-preview" className="text-sm font-semibold text-content">
                      {t('data.import.sourcePreview')}
                    </h3>
                    <p className="mt-1 break-words text-sm text-content-muted">
                      {t('data.import.parsedSummary', {
                        rows: parsed.rows.length,
                        columns: parsed.headers.length,
                      })}
                    </p>
                    <p className="mt-1 break-all text-xs text-content-muted">{parsed.fileName}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                      {t('data.import.headers')}
                    </p>
                    <ul className="mt-2 flex min-w-0 flex-wrap gap-2">
                      {parsed.headers.map((header, index) => (
                        <li
                          key={`${index}-${header}`}
                          className="max-w-full break-all rounded-lg bg-surface-muted px-2.5 py-1 text-xs text-content"
                        >
                          {header || t('data.import.unnamedColumn', { column: index + 1 })}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="min-w-0 space-y-2">
                    {parsed.rows.slice(0, 3).map((row, index) => (
                      <div
                        key={index}
                        className="grid min-w-0 gap-1 rounded-xl border border-line-subtle p-3 text-xs sm:grid-cols-[5rem_minmax(0,1fr)]"
                      >
                        <span className="font-semibold text-content-muted">
                          {t('data.import.row', { row: index + 2 })}
                        </span>
                        <span className="min-w-0 break-words text-content">{row.join(' | ')}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {parsed && headerOptions && (
                <section className="min-w-0 space-y-4" aria-labelledby="data-mapping">
                  <div>
                    <h3 id="data-mapping" className="text-sm font-semibold text-content">
                      {t('data.import.mappingTitle')}
                    </h3>
                    <p className="mt-1 break-words text-sm leading-relaxed text-content-muted">
                      {t('data.import.mappingDescription')}
                    </p>
                  </div>
                  <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                    {MAPPING_FIELDS.map((field) => {
                      const error = errors[field.key]?.message;
                      return (
                        <Select
                          key={field.key}
                          id={`data-mapping-${field.key}`}
                          label={t(`data.mapping.${field.key}`)}
                          {...(field.key === 'category'
                            ? { hint: t('data.mapping.categoryHint') }
                            : {})}
                          placeholder={t('data.import.selectColumn')}
                          options={headerOptions}
                          required={field.required}
                          disabled={isSubmitting}
                          {...(error ? { error: t(error) } : {})}
                          {...register(field.key)}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {parsed && (
                <section className="min-w-0 space-y-4" aria-labelledby="data-mapped-preview">
                  <h3 id="data-mapped-preview" className="text-sm font-semibold text-content">
                    {t('data.import.mappedPreview')}
                  </h3>
                  {!mappingComplete ? (
                    <p className="break-words text-sm text-content-muted">
                      {t('data.import.mappingRequired')}
                    </p>
                  ) : (
                    <>
                      <div
                        className="flex flex-wrap gap-x-4 gap-y-2 break-words rounded-2xl bg-surface-muted px-4 py-3 text-sm"
                        role="status"
                        aria-live="polite"
                      >
                        <span className="font-semibold text-income-700 dark:text-income-300">
                          {t('data.import.ready', { count: preparation?.records.length ?? 0 })}
                        </span>
                        <span className="text-content-muted">
                          {t('data.import.skipped', { count: preparation?.skippedCount ?? 0 })}
                        </span>
                        <span className="text-content-muted">
                          {t('data.import.errors', { count: preparation?.errors.length ?? 0 })}
                        </span>
                      </div>

                      <div className="grid min-w-0 gap-3">
                        {parsed.rows.slice(0, 5).map((row, index) => {
                          const rowNumber = index + 2;
                          const rowErrors = preparation?.errors.find(
                            (item) => item.row === rowNumber,
                          )?.errors;
                          const skipped = preparation?.skippedRows.includes(rowNumber) ?? false;
                          return (
                            <article
                              key={rowNumber}
                              className="min-w-0 rounded-2xl border border-line p-4"
                              aria-label={t('data.import.rowNumber', { row: rowNumber })}
                            >
                              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <h4 className="text-sm font-semibold text-content">
                                  {t('data.import.rowNumber', { row: rowNumber })}
                                </h4>
                                <span className="break-words text-xs font-medium text-content-muted">
                                  {skipped
                                    ? t('data.import.skippedRow')
                                    : rowErrors?.length
                                      ? t('data.import.invalid')
                                      : t('data.import.valid')}
                                </span>
                              </div>
                              <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
                                {MAPPING_FIELDS.map((field) => {
                                  const selectedColumn = mapping[field.key];
                                  const column = Number(selectedColumn);
                                  const value =
                                    selectedColumn && Number.isInteger(column) && column >= 0
                                      ? (row[column] ?? '')
                                      : '';
                                  return (
                                    <div key={field.key} className="min-w-0">
                                      <dt className="text-xs text-content-muted">
                                        {t(`data.mapping.${field.key}`)}
                                      </dt>
                                      <dd className="mt-0.5 min-w-0 break-words text-sm font-medium text-content">
                                        {value || '—'}
                                      </dd>
                                    </div>
                                  );
                                })}
                              </dl>
                              {rowErrors && rowErrors.length > 0 && (
                                <ul className="mt-3 space-y-1 border-t border-line-subtle pt-3">
                                  {rowErrors.map((error) => (
                                    <li
                                      key={error}
                                      className="break-words text-xs font-medium text-expense-700 dark:text-expense-400"
                                    >
                                      {t(ERROR_TRANSLATION_KEYS[error])}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </article>
                          );
                        })}
                      </div>

                      {preparation && preparation.errors.length > 0 && (
                        <section className="min-w-0" aria-labelledby="data-row-errors">
                          <h4 id="data-row-errors" className="text-sm font-semibold text-content">
                            {t('data.import.rowErrors')}
                          </h4>
                          <ul className="mt-2 space-y-2">
                            {preparation.errors.map((item) => (
                              <li
                                key={item.row}
                                className="break-words rounded-xl border border-expense-200 bg-expense-50 px-3 py-2 text-xs text-expense-700 dark:border-expense-500/30 dark:bg-expense-500/10 dark:text-expense-300"
                              >
                                <span className="font-semibold">
                                  {t('data.import.rowNumber', { row: item.row })}:{' '}
                                </span>
                                {item.errors
                                  .map((error) => t(ERROR_TRANSLATION_KEYS[error]))
                                  .join(' ')}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </>
                  )}
                </section>
              )}

              <div className="flex flex-col gap-3 border-t border-line-subtle pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="break-words text-sm text-content-muted">
                  {t('data.import.confirmHint')}
                </p>
                <Button
                  type="submit"
                  className="w-full sm:w-auto"
                  leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
                  loading={isSubmitting}
                  disabled={!preparation || preparation.records.length === 0}
                >
                  {t('data.import.confirm')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {notice && (
        <div className="mt-6 min-w-0">
          <NoticeMessage notice={notice} />
        </div>
      )}
    </div>
  );
}
