import { getCurrencyFractionDigits, isSupportedCurrency } from '@/lib/currency';
import type { IncomeExpenseInput, TransferInput } from '@/lib/transaction-service';
import type { Category, PaymentMethod, Transaction, TransactionType, Wallet } from '@/types';

export const TRANSACTION_CSV_HEADERS = [
  'date',
  'time',
  'type',
  'amount',
  'currency',
  'wallet',
  'destinationWallet',
  'category',
  'note',
  'tags',
  'paymentMethod',
  'exchangeRate',
  'exchangeRateBase',
] as const;

export type TransactionCsvHeader = (typeof TRANSACTION_CSV_HEADERS)[number];
export type CsvCell = string | number | null | undefined;

export interface TransactionExportRow {
  date: string;
  time: string;
  type: TransactionType;
  amount: number;
  currency: string;
  wallet: string;
  destinationWallet: string;
  category: string;
  note: string;
  tags: string;
  paymentMethod: string;
  exchangeRate: number;
  exchangeRateBase: string;
}

export interface TransactionFingerprintInput {
  occurredAt: string;
  type: TransactionType;
  amountMinor: number;
  currency: string;
  walletId: string;
  categoryId?: string;
  destinationWalletId?: string;
  note?: string;
}

export interface TransactionImportMapping {
  date: string;
  time?: string;
  type: string;
  amount: string;
  currency: string;
  wallet: string;
  destinationWallet?: string;
  category: string;
  note?: string;
  tags?: string;
  paymentMethod?: string;
}

export type DataPortabilityErrorCode =
  | 'INVALID_DATE'
  | 'INVALID_TYPE'
  | 'INVALID_AMOUNT'
  | 'UNSUPPORTED_CURRENCY'
  | 'WALLET_NOT_FOUND'
  | 'AMBIGUOUS_WALLET'
  | 'CATEGORY_REQUIRED'
  | 'CATEGORY_NOT_FOUND'
  | 'AMBIGUOUS_CATEGORY'
  | 'CATEGORY_KIND_MISMATCH'
  | 'DESTINATION_REQUIRED'
  | 'DESTINATION_NOT_FOUND'
  | 'AMBIGUOUS_DESTINATION'
  | 'SAME_WALLET'
  | 'INVALID_PAYMENT_METHOD';

export interface ImportRowError {
  row: number;
  errors: DataPortabilityErrorCode[];
}

export interface PreparedIncomeExpenseTransaction {
  kind: 'income-expense';
  fingerprint: string;
  input: IncomeExpenseInput;
}

export interface PreparedTransferTransaction {
  kind: 'transfer';
  fingerprint: string;
  input: TransferInput;
}

export type PreparedTransaction = PreparedIncomeExpenseTransaction | PreparedTransferTransaction;

export interface PrepareMappedTransactionsOptions {
  userId: string;
  rows: readonly (readonly string[])[];
  mapping: TransactionImportMapping;
  wallets: readonly Wallet[];
  categories: readonly Category[];
  existingTransactions: readonly Transaction[];
}

export interface PrepareMappedTransactionsResult {
  records: PreparedTransaction[];
  errors: ImportRowError[];
  skippedRows: number[];
  skippedCount: number;
}

export type CsvParseErrorCode =
  'UNCLOSED_QUOTE' | 'UNEXPECTED_QUOTE' | 'CHARACTER_AFTER_QUOTE' | 'INCONSISTENT_COLUMNS';

export class CsvParseError extends Error {
  readonly code: CsvParseErrorCode;
  readonly line: number;

  constructor(code: CsvParseErrorCode, line: number) {
    super(`CSV ${code} at line ${line}`);
    this.name = 'CsvParseError';
    this.code = code;
    this.line = line;
  }
}

const UTF8_BOM = '\uFEFF';
const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'cash',
  'bank_transfer',
  'card',
  'e_wallet',
  'other',
];

function activeForUser(transaction: Transaction, userId: string): boolean {
  return transaction.userId === userId && transaction.deletedAt == null;
}

function selectExportTransactions(
  userId: string,
  transactions: readonly Transaction[],
): Transaction[] {
  const selected: Transaction[] = [];
  const transferGroups = new Map<string, Transaction[]>();

  for (const transaction of transactions) {
    if (!activeForUser(transaction, userId)) continue;
    if (transaction.type === 'debt_out' || transaction.type === 'debt_in') continue;
    if (transaction.type !== 'transfer') {
      selected.push(transaction);
      continue;
    }
    if (!transaction.transferGroupId) {
      if (transaction.transferLeg !== 'destination') selected.push(transaction);
      continue;
    }
    const legs = transferGroups.get(transaction.transferGroupId) ?? [];
    legs.push(transaction);
    transferGroups.set(transaction.transferGroupId, legs);
  }

  for (const legs of transferGroups.values()) {
    const source = legs.find((transaction) => transaction.transferLeg === 'source');
    if (source) selected.push(source);
  }

  return selected.sort(
    (left, right) =>
      left.occurredAt.localeCompare(right.occurredAt) || left.id.localeCompare(right.id),
  );
}

function splitOccurredAt(value: string): { date: string; time: string } {
  const separator = value.indexOf('T');
  if (separator < 0) return { date: value, time: '' };
  return { date: value.slice(0, separator), time: value.slice(separator + 1) };
}

export function buildTransactionExportRows(
  userId: string,
  transactions: readonly Transaction[],
  wallets: readonly Pick<Wallet, 'id' | 'name'>[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): TransactionExportRow[] {
  const walletNames = new Map(wallets.map((wallet) => [wallet.id, wallet.name]));
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

  return selectExportTransactions(userId, transactions).map((transaction) => {
    const { date, time } = splitOccurredAt(transaction.occurredAt);
    const isTransfer = transaction.type === 'transfer';
    return {
      date,
      time,
      type: transaction.type,
      amount: transaction.amountMinor / 10 ** getCurrencyFractionDigits(transaction.currency),
      currency: transaction.currency,
      wallet: walletNames.get(transaction.walletId) ?? transaction.walletId,
      destinationWallet:
        isTransfer && transaction.destinationWalletId
          ? (walletNames.get(transaction.destinationWalletId) ?? transaction.destinationWalletId)
          : '',
      category:
        !isTransfer && transaction.categoryId
          ? (categoryNames.get(transaction.categoryId) ?? transaction.categoryId)
          : '',
      note: transaction.note ?? '',
      tags: transaction.tags.join('; '),
      paymentMethod: transaction.paymentMethod ?? '',
      exchangeRate: transaction.exchangeRate,
      exchangeRateBase: transaction.exchangeRateBase,
    };
  });
}

export function mitigateFormulaInjection(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

function serializeCsvCell(value: CsvCell): string {
  if (value == null) return '';
  const text = mitigateFormulaInjection(String(value));
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function stringifyCsv(rows: readonly (readonly CsvCell[])[]): string {
  return `${UTF8_BOM}${rows.map((row) => row.map(serializeCsvCell).join(',')).join('\r\n')}`;
}

export function transactionsToCsv(
  userId: string,
  transactions: readonly Transaction[],
  wallets: readonly Pick<Wallet, 'id' | 'name'>[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): string {
  const rows = buildTransactionExportRows(userId, transactions, wallets, categories);
  return stringifyCsv([
    TRANSACTION_CSV_HEADERS,
    ...rows.map((row) => TRANSACTION_CSV_HEADERS.map((header) => row[header])),
  ]);
}

export function parseCsv(input: string): string[][] {
  const text = input.startsWith(UTF8_BOM) ? input.slice(1) : input;
  const rows: string[][] = [];
  const rowLines: number[] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let quoteClosed = false;
  let rowStarted = false;
  let line = 1;
  let rowStartLine = 1;

  const finishField = () => {
    row.push(field);
    field = '';
    quoteClosed = false;
    rowStarted = true;
  };

  const finishRow = () => {
    finishField();
    rows.push(row);
    rowLines.push(rowStartLine);
    row = [];
    rowStarted = false;
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] ?? '';

    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        field += character;
        if (character === '\r') {
          if (text[index + 1] === '\n') {
            field += '\n';
            index += 1;
          }
          line += 1;
        } else if (character === '\n') {
          line += 1;
        }
      }
      rowStarted = true;
      continue;
    }

    if (quoteClosed) {
      if (character === ',') {
        finishField();
      } else if (character === '\r' || character === '\n') {
        finishRow();
        if (character === '\r' && text[index + 1] === '\n') index += 1;
        line += 1;
        rowStartLine = line;
      } else {
        throw new CsvParseError('CHARACTER_AFTER_QUOTE', line);
      }
      continue;
    }

    if (character === '"') {
      if (field.length > 0) throw new CsvParseError('UNEXPECTED_QUOTE', line);
      inQuotes = true;
      rowStarted = true;
    } else if (character === ',') {
      finishField();
    } else if (character === '\r' || character === '\n') {
      if (rowStarted || field.length > 0 || row.length > 0) finishRow();
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      line += 1;
      rowStartLine = line;
    } else {
      field += character;
      rowStarted = true;
    }
  }

  if (inQuotes) throw new CsvParseError('UNCLOSED_QUOTE', line);
  if (rowStarted || field.length > 0 || row.length > 0) finishRow();

  const columnCount = rows[0]?.length ?? 0;
  for (let index = 1; index < rows.length; index += 1) {
    if (rows[index]?.length !== columnCount) {
      throw new CsvParseError('INCONSISTENT_COLUMNS', rowLines[index] ?? line);
    }
  }
  return rows;
}

export async function createTransactionsXlsx(
  userId: string,
  transactions: readonly Transaction[],
  wallets: readonly Pick<Wallet, 'id' | 'name'>[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): Promise<Blob> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'iPungApps';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Transactions');
  const rows = buildTransactionExportRows(userId, transactions, wallets, categories);
  const widths = TRANSACTION_CSV_HEADERS.map((header) => {
    const contentWidth = rows.reduce(
      (widest, row) => Math.max(widest, String(row[header]).length),
      header.length,
    );
    const minimum = header === 'date' ? 21 : header === 'note' || header === 'tags' ? 24 : 12;
    return Math.min(60, Math.max(minimum, contentWidth + 2));
  });

  worksheet.columns = TRANSACTION_CSV_HEADERS.map((header, index) => ({
    header,
    width: widths[index] ?? 12,
  }));

  for (const row of rows) {
    worksheet.addRow([
      new Date(`${row.date}T00:00:00.000Z`),
      row.time,
      row.type,
      row.amount,
      row.currency,
      row.wallet,
      row.destinationWallet,
      row.category,
      row.note,
      row.tags,
      row.paymentMethod,
      row.exchangeRate,
      row.exchangeRateBase,
    ]);
  }

  const header = worksheet.getRow(1);
  header.height = 24;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
    cell.alignment = { vertical: 'middle' };
  });
  const columnNumber = (header: TransactionCsvHeader) =>
    TRANSACTION_CSV_HEADERS.indexOf(header) + 1;
  worksheet.getColumn(columnNumber('date')).numFmt = 'yyyy-mm-dd';
  worksheet.getColumn(columnNumber('amount')).numFmt = '0.################';
  worksheet.getColumn(columnNumber('exchangeRate')).numFmt = '0.0000000000';
  worksheet.getColumn(columnNumber('note')).alignment = { wrapText: true, vertical: 'top' };
  worksheet.getColumn(columnNumber('tags')).alignment = { wrapText: true, vertical: 'top' };
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer as unknown as ArrayBuffer);
  return new Blob([bytes.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function downloadBlob(blob: Blob, fileName: string): boolean {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof URL.revokeObjectURL !== 'function'
  ) {
    return false;
  }

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    globalThis.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
  return true;
}

function exportFileName(extension: 'csv' | 'xlsx'): string {
  return `ipungapps-transactions-${new Date().toISOString().slice(0, 10)}.${extension}`;
}

export function downloadTransactionsCsv(
  userId: string,
  transactions: readonly Transaction[],
  wallets: readonly Pick<Wallet, 'id' | 'name'>[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): boolean {
  const csv = transactionsToCsv(userId, transactions, wallets, categories);
  return downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), exportFileName('csv'));
}

export async function downloadTransactionsXlsx(
  userId: string,
  transactions: readonly Transaction[],
  wallets: readonly Pick<Wallet, 'id' | 'name'>[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): Promise<boolean> {
  const workbook = await createTransactionsXlsx(userId, transactions, wallets, categories);
  return downloadBlob(workbook, exportFileName('xlsx'));
}

export function transactionFingerprint(input: TransactionFingerprintInput): string {
  return JSON.stringify([
    input.occurredAt.trim(),
    input.type,
    input.amountMinor,
    input.currency.trim().toUpperCase(),
    input.walletId,
    input.categoryId ?? '',
    input.destinationWalletId ?? '',
    input.note?.trim() ?? '',
  ]);
}

function normalizeName(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase();
}

function createNameIndex<
  T extends { id: string; name: string; userId: string; deletedAt?: string },
>(items: readonly T[], userId: string, includeArchived = false): Map<string, T[]> {
  const index = new Map<string, T[]>();
  for (const item of items) {
    if (item.userId !== userId || item.deletedAt != null) continue;
    if (!includeArchived && 'isArchived' in item && item.isArchived) continue;
    const key = normalizeName(item.name);
    if (!key) continue;
    const matches = index.get(key) ?? [];
    matches.push(item);
    index.set(key, matches);
  }
  return index;
}

type EntityResolution<T> = { value: T } | { error: DataPortabilityErrorCode };

function resolveEntity<T extends { id: string; name: string }>(
  index: Map<string, T[]>,
  rawName: string,
  missing: DataPortabilityErrorCode,
  ambiguous: DataPortabilityErrorCode,
): EntityResolution<T> {
  const matches = index.get(normalizeName(rawName)) ?? [];
  const value = matches[0];
  if (!value) return { error: missing };
  if (matches.length > 1) return { error: ambiguous };
  return { value };
}

function restoreSpreadsheetText(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

function mappedCell(
  row: readonly string[],
  mapping: TransactionImportMapping,
  key: keyof TransactionImportMapping,
): string {
  const selectedColumn = mapping[key];
  if (!selectedColumn) return '';
  const column = Number(selectedColumn);
  if (!Number.isInteger(column) || column < 0) return '';
  return restoreSpreadsheetText(row[column] ?? '');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

function validTime(hour: number, minute: number, second: number, millisecond: number): boolean {
  return (
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59 &&
    second >= 0 &&
    second <= 59 &&
    millisecond >= 0 &&
    millisecond <= 999
  );
}

export function parsePortabilityDate(value: string, timeValue = ''): string | null {
  const date = value.trim();
  const time = timeValue.trim();

  if (time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/.exec(
      time,
    );
    if (!timeMatch) return null;
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    const day = Number(date.slice(8, 10));
    const hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2]);
    const second = Number(timeMatch[3] ?? 0);
    const millisecond = Number((timeMatch[4] ?? '').padEnd(3, '0'));
    if (!isValidCalendarDate(year, month, day) || !validTime(hour, minute, second, millisecond)) {
      return null;
    }
    const zone = timeMatch[5];
    if (!zone) {
      const local = new Date(year, month - 1, day, hour, minute, second, millisecond);
      return Number.isNaN(local.getTime()) ? null : local.toISOString();
    }
    if (zone !== 'Z') {
      const offsetHour = Number(zone.slice(1, 3));
      const offsetMinute = Number(zone.slice(4, 6));
      if (offsetHour > 23 || offsetMinute > 59) return null;
    }
    const normalized = `${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.${String(millisecond).padStart(3, '0')}${zone}`;
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    const day = Number(date.slice(8, 10));
    if (!isValidCalendarDate(year, month, day)) return null;
    const local = new Date(year, month - 1, day);
    return Number.isNaN(local.getTime()) ? null : local.toISOString();
  }

  const match =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/.exec(
      date,
    );
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? 0);
  const millisecond = Number((match[7] ?? '').padEnd(3, '0'));
  if (!isValidCalendarDate(year, month, day) || !validTime(hour, minute, second, millisecond)) {
    return null;
  }

  const zone = match[8];
  if (!zone) {
    const local = new Date(year, month - 1, day, hour, minute, second, millisecond);
    return Number.isNaN(local.getTime()) ? null : local.toISOString();
  }
  if (zone !== 'Z') {
    const offsetHour = Number(zone.slice(1, 3));
    const offsetMinute = Number(zone.slice(4, 6));
    if (offsetHour > 23 || offsetMinute > 59) return null;
  }
  const normalized = `${date.slice(0, 10)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.${String(millisecond).padStart(3, '0')}${zone}`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function parseMajorAmount(value: string): number | null {
  const normalized = value.trim().replaceAll(' ', '');
  if (!normalized) return null;
  let candidate = normalized;
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(candidate)) {
    candidate = candidate.replaceAll(',', '');
  } else if (/^\d+(?:,\d+)?$/.test(candidate)) {
    candidate = candidate.replace(',', '.');
  }
  if (!/^\d+(?:\.\d+)?$/.test(candidate)) return null;
  const amount = Number(candidate);
  return Number.isFinite(amount) ? amount : null;
}

function parseTags(value: string): string[] {
  const tags = value
    .split(/[;,]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  return [...new Set(tags)];
}

export function prepareMappedTransactions({
  userId,
  rows,
  mapping,
  wallets,
  categories,
  existingTransactions,
}: PrepareMappedTransactionsOptions): PrepareMappedTransactionsResult {
  const walletIndex = createNameIndex(wallets, userId);
  const categoryIndex = createNameIndex(categories, userId);
  const records: PreparedTransaction[] = [];
  const errors: ImportRowError[] = [];
  const skippedRows: number[] = [];
  const fingerprints = new Set(
    selectExportTransactions(userId, existingTransactions).map((transaction) =>
      transactionFingerprint({
        occurredAt: transaction.occurredAt,
        type: transaction.type,
        amountMinor: transaction.amountMinor,
        currency: transaction.currency,
        walletId: transaction.walletId,
        ...(transaction.categoryId ? { categoryId: transaction.categoryId } : {}),
        ...(transaction.destinationWalletId
          ? { destinationWalletId: transaction.destinationWalletId }
          : {}),
        ...(transaction.note ? { note: transaction.note } : {}),
      }),
    ),
  );

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const rowErrors: DataPortabilityErrorCode[] = [];
    const occurredAt = parsePortabilityDate(
      mappedCell(row, mapping, 'date'),
      mappedCell(row, mapping, 'time'),
    );
    if (!occurredAt) rowErrors.push('INVALID_DATE');

    const rawType = mappedCell(row, mapping, 'type').trim().toLowerCase();
    const type: TransactionType | null =
      rawType === 'income' || rawType === 'expense' || rawType === 'transfer' ? rawType : null;
    if (!type) rowErrors.push('INVALID_TYPE');

    const currency = mappedCell(row, mapping, 'currency').trim().toUpperCase();
    const supportedCurrency = isSupportedCurrency(currency);
    if (!supportedCurrency) rowErrors.push('UNSUPPORTED_CURRENCY');

    const amount = parseMajorAmount(mappedCell(row, mapping, 'amount'));
    if (amount == null || amount <= 0) rowErrors.push('INVALID_AMOUNT');
    let amountMinor: number | null = null;
    if (amount != null && amount > 0 && supportedCurrency) {
      const converted = Math.round(amount * 10 ** getCurrencyFractionDigits(currency));
      if (Number.isSafeInteger(converted) && converted > 0) amountMinor = converted;
      else rowErrors.push('INVALID_AMOUNT');
    }

    const walletResolution = resolveEntity(
      walletIndex,
      mappedCell(row, mapping, 'wallet'),
      'WALLET_NOT_FOUND',
      'AMBIGUOUS_WALLET',
    );
    const wallet = 'value' in walletResolution ? walletResolution.value : undefined;
    if ('error' in walletResolution) rowErrors.push(walletResolution.error);

    let category: Category | undefined;
    if (type === 'income' || type === 'expense') {
      const categoryName = mappedCell(row, mapping, 'category');
      if (!categoryName.trim()) {
        rowErrors.push('CATEGORY_REQUIRED');
      } else {
        const resolution = resolveEntity(
          categoryIndex,
          categoryName,
          'CATEGORY_NOT_FOUND',
          'AMBIGUOUS_CATEGORY',
        );
        category = 'value' in resolution ? resolution.value : undefined;
        if ('error' in resolution) rowErrors.push(resolution.error);
        else if (resolution.value.kind !== type) rowErrors.push('CATEGORY_KIND_MISMATCH');
      }
    }

    let destination: Wallet | undefined;
    if (type === 'transfer') {
      const destinationName = mappedCell(row, mapping, 'destinationWallet');
      if (!destinationName.trim()) {
        rowErrors.push('DESTINATION_REQUIRED');
      } else {
        const resolution = resolveEntity(
          walletIndex,
          destinationName,
          'DESTINATION_NOT_FOUND',
          'AMBIGUOUS_DESTINATION',
        );
        destination = 'value' in resolution ? resolution.value : undefined;
        if ('error' in resolution) rowErrors.push(resolution.error);
      }
      if (wallet && destination && wallet.id === destination.id) rowErrors.push('SAME_WALLET');
    }

    const rawPaymentMethod = mappedCell(row, mapping, 'paymentMethod').trim().toLowerCase();
    const paymentMethod = PAYMENT_METHODS.find((method) => method === rawPaymentMethod);
    if (rawPaymentMethod && !paymentMethod) rowErrors.push('INVALID_PAYMENT_METHOD');

    if (rowErrors.length > 0) {
      errors.push({ row: rowNumber, errors: rowErrors });
      return;
    }
    if (!occurredAt || !type || amountMinor == null || !wallet) return;

    const note = mappedCell(row, mapping, 'note').trim();
    const tags = parseTags(mappedCell(row, mapping, 'tags'));
    const common = {
      amountMinor,
      currency,
      occurredAt,
      tags,
      ...(note ? { note } : {}),
    };
    const fingerprint = transactionFingerprint({
      occurredAt,
      type,
      amountMinor,
      currency,
      walletId: wallet.id,
      ...(type !== 'transfer' && category ? { categoryId: category.id } : {}),
      ...(type === 'transfer' && destination ? { destinationWalletId: destination.id } : {}),
      ...(note ? { note } : {}),
    });

    if (fingerprints.has(fingerprint)) {
      skippedRows.push(rowNumber);
      return;
    }
    fingerprints.add(fingerprint);

    if (type === 'transfer') {
      if (!destination) return;
      records.push({
        kind: 'transfer',
        fingerprint,
        input: {
          ...common,
          sourceWalletId: wallet.id,
          destinationWalletId: destination.id,
        },
      });
      return;
    }

    if (!category) return;
    records.push({
      kind: 'income-expense',
      fingerprint,
      input: {
        ...common,
        type,
        walletId: wallet.id,
        categoryId: category.id,
        ...(paymentMethod ? { paymentMethod } : {}),
      },
    });
  });

  return { records, errors, skippedRows, skippedCount: skippedRows.length };
}
