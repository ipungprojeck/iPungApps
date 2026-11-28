import { describe, expect, it } from 'vitest';
import {
  buildTransactionExportRows,
  createTransactionsXlsx,
  CsvParseError,
  parseCsv,
  parsePortabilityDate,
  prepareMappedTransactions,
  stringifyCsv,
  TRANSACTION_CSV_HEADERS,
  transactionsToCsv,
  type TransactionExportRow,
} from './data-portability';
import type { Category, Transaction, Wallet } from '@/types';

function wallet(id: string, name: string, currency = 'IDR', archived = false): Wallet {
  return {
    id,
    userId: 'user-1',
    name,
    type: 'cash',
    currency,
    openingBalanceMinor: 0,
    color: '#000000',
    isArchived: archived,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function category(id: string, name: string, kind: 'income' | 'expense'): Category {
  return {
    id,
    userId: 'user-1',
    name,
    kind,
    color: '#000000',
    isSystem: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'transaction-1',
    userId: 'user-1',
    walletId: 'wallet-1',
    categoryId: 'category-1',
    type: 'expense',
    amountMinor: 12_345,
    currency: 'USD',
    exchangeRate: 16_000,
    exchangeRateBase: 'IDR',
    occurredAt: '2026-11-26T10:15:30.000Z',
    status: 'cleared',
    tags: ['food', 'travel'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function exportRow(overrides: Partial<TransactionExportRow> = {}): TransactionExportRow {
  return {
    date: '2026-11-26',
    time: '10:15:30.000Z',
    type: 'expense',
    amount: 123.45,
    currency: 'USD',
    wallet: 'Cash',
    destinationWallet: '',
    category: 'Food',
    note: 'Lunch',
    tags: 'food; travel',
    paymentMethod: 'card',
    exchangeRate: 16_000,
    exchangeRateBase: 'IDR',
    ...overrides,
  };
}

function rowStrings(row: TransactionExportRow): string[] {
  return TRANSACTION_CSV_HEADERS.map((header) => String(row[header]));
}

const wallets = [wallet('wallet-1', 'Cash', 'USD'), wallet('wallet-2', 'Savings', 'IDR')];
const categories = [
  category('category-1', 'Food', 'expense'),
  category('category-2', 'Salary', 'income'),
];

function prepareRows(
  rows: readonly (readonly string[])[],
  existingTransactions: Transaction[] = [],
) {
  return prepareMappedTransactions({
    userId: 'user-1',
    rows,
    mapping: {
      date: '0',
      time: '1',
      type: '2',
      amount: '3',
      currency: '4',
      wallet: '5',
      destinationWallet: '6',
      category: '7',
      note: '8',
      tags: '9',
      paymentMethod: '10',
    },
    wallets,
    categories,
    existingTransactions,
  });
}

function prepare(rows: readonly TransactionExportRow[], existingTransactions: Transaction[] = []) {
  return prepareRows(rows.map(rowStrings), existingTransactions);
}

describe('CSV portability', () => {
  it('round-trips quoted commas, quotes, CRLF, multiline fields, and a BOM', () => {
    const rows = [
      ['date', 'note', 'empty'],
      ['2026-11-26', 'Comma, quote " and\r\nnew line', ''],
      ['2026-11-27', '=1+1', 'last'],
    ];
    const csv = stringifyCsv(rows);

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Comma, quote "" and\r\nnew line"');
    expect(parseCsv(csv)).toEqual([rows[0], rows[1], ['2026-11-27', "'=1+1", 'last']]);
  });

  it('mitigates formula injection and restores mitigated text during import preparation', () => {
    const csv = stringifyCsv([['=1+1', '+SUM(A1)', '-2', '@command', 'ordinary', -1]]);
    expect(parseCsv(csv)).toEqual([["'=1+1", "'+SUM(A1)", "'-2", "'@command", 'ordinary', "'-1"]]);

    const result = prepare([exportRow({ note: "'=SUM(A1:A3)", tags: "'@tag", paymentMethod: '' })]);
    expect(result.records[0]?.kind).toBe('income-expense');
    if (result.records[0]?.kind === 'income-expense') {
      expect(result.records[0].input.note).toBe('=SUM(A1:A3)');
      expect(result.records[0].input.tags).toEqual(['@tag']);
    }
  });

  it.each([
    ['a,b\n"unclosed,2', 'UNCLOSED_QUOTE'],
    ['a,b\nfoo"bar,2', 'UNEXPECTED_QUOTE'],
    ['a,b\n"foo"x,2', 'CHARACTER_AFTER_QUOTE'],
    ['a,b\n1', 'INCONSISTENT_COLUMNS'],
    ['a,b\n1,2,3', 'INCONSISTENT_COLUMNS'],
  ])('rejects malformed CSV: %s', (csv, code) => {
    expect(() => parseCsv(csv)).toThrowError(CsvParseError);
    try {
      parseCsv(csv);
    } catch (error) {
      expect(error).toBeInstanceOf(CsvParseError);
      expect((error as CsvParseError).code).toBe(code);
    }
  });
});

describe('transaction export', () => {
  it('exports active user rows, one transfer source leg, major amounts, and no receipt data', () => {
    const source = transaction({
      id: 'transfer-source',
      type: 'transfer',
      walletId: 'wallet-1',
      destinationWalletId: 'wallet-2',
      transferGroupId: 'transfer-group',
      transferLeg: 'source',
      note: 'Move money',
      receiptId: 'receipt-1',
    });
    const destination = transaction({
      id: 'transfer-destination',
      type: 'transfer',
      walletId: 'wallet-2',
      destinationWalletId: 'wallet-1',
      transferGroupId: 'transfer-group',
      transferLeg: 'destination',
      amountMinor: 1_972_000,
      currency: 'IDR',
    });
    delete source.categoryId;
    delete destination.categoryId;
    const deleted = transaction({ id: 'deleted', deletedAt: '2026-11-27T00:00:00.000Z' });
    const otherUser = transaction({ id: 'other-user', userId: 'user-2' });
    const pending = transaction({ id: 'pending', status: 'pending' });

    const rows = buildTransactionExportRows(
      'user-1',
      [source, destination, deleted, otherUser, pending],
      wallets,
      categories,
    );

    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.type === 'transfer')).toHaveLength(1);
    const transfer = rows.find((row) => row.type === 'transfer');
    expect(transfer).toMatchObject({
      date: '2026-11-26',
      time: '10:15:30.000Z',
      amount: 123.45,
      currency: 'USD',
      wallet: 'Cash',
      destinationWallet: 'Savings',
      category: '',
      exchangeRate: 16_000,
      exchangeRateBase: 'IDR',
    });
    expect(transfer).not.toHaveProperty('receiptId');
    expect(transactionsToCsv('user-1', [source, destination], wallets, categories)).toContain(
      '\uFEFFdate,time,type,amount',
    );
  });

  it('omits debt ledger legs because they are not user-facing cash-flow rows', () => {
    const opening = transaction({ id: 'opening', type: 'debt_out', amountMinor: 51_000 });
    const payment = transaction({ id: 'payment', type: 'debt_in', amountMinor: 53_000 });
    const income = transaction({ id: 'income', type: 'income' });

    const rows = buildTransactionExportRows(
      'user-1',
      [opening, payment, income],
      wallets,
      categories,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.type).toBe('income');
  });

  it('creates a real styled XLSX workbook with numeric amounts and a frozen header', async () => {
    const blob = await createTransactionsXlsx('user-1', [transaction()], wallets, categories);
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    const ExcelJS = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const worksheet = workbook.getWorksheet('Transactions');
    const headerValues = worksheet?.getRow(1).values as unknown[] | undefined;
    expect(headerValues?.slice(1)).toEqual([...TRANSACTION_CSV_HEADERS]);
    expect(worksheet?.getCell('D2').value).toBe(123.45);
    expect(worksheet?.getCell('A2').value).toBeInstanceOf(Date);
    expect(worksheet?.views[0]?.state).toBe('frozen');
    expect(worksheet?.getRow(1).getCell(1).font.bold).toBe(true);
  }, 15_000);
});

describe('mapped transaction import', () => {
  it('maps names case-insensitively, converts major units, and prepares transfers', () => {
    const result = prepare([
      exportRow({ wallet: 'cAsH', category: 'fOoD', note: "'=SUM(A1)" }),
      exportRow({
        date: '2026-11-27',
        time: '',
        type: 'income',
        amount: 2_500,
        currency: 'IDR',
        wallet: 'Cash',
        category: 'SALARY',
        note: '',
        tags: '',
        paymentMethod: '',
      }),
      exportRow({
        type: 'transfer',
        wallet: 'Cash',
        destinationWallet: 'sAvInGs',
        category: '',
        note: 'Transfer',
        paymentMethod: '',
      }),
    ]);

    expect(result.errors).toEqual([]);
    expect(result.records).toHaveLength(3);
    const incomeExpense = result.records[0];
    expect(incomeExpense?.kind).toBe('income-expense');
    if (incomeExpense?.kind === 'income-expense') {
      expect(incomeExpense.input).toMatchObject({
        type: 'expense',
        amountMinor: 12_345,
        currency: 'USD',
        walletId: 'wallet-1',
        categoryId: 'category-1',
        note: '=SUM(A1)',
        tags: ['food', 'travel'],
        paymentMethod: 'card',
      });
      expect(incomeExpense.fingerprint).toBeTruthy();
    }
    const income = result.records[1];
    if (income?.kind === 'income-expense') {
      expect(income.input.amountMinor).toBe(2_500);
      expect(income.input.categoryId).toBe('category-2');
    }
    const transfer = result.records[2];
    expect(transfer?.kind).toBe('transfer');
    if (transfer?.kind === 'transfer') {
      expect(transfer.input).toMatchObject({
        amountMinor: 12_345,
        sourceWalletId: 'wallet-1',
        destinationWalletId: 'wallet-2',
      });
    }
  });

  it('treats unmapped optional columns as empty instead of the first CSV column', () => {
    const result = prepareMappedTransactions({
      userId: 'user-1',
      rows: [['2026-11-26', 'expense', '12.34', 'USD', 'Cash', 'Food']],
      mapping: {
        date: '0',
        type: '1',
        amount: '2',
        currency: '3',
        wallet: '4',
        category: '5',
      },
      wallets,
      categories,
      existingTransactions: [],
    });

    expect(result.errors).toEqual([]);
    expect(result.records).toHaveLength(1);
    if (result.records[0]?.kind === 'income-expense') {
      expect(result.records[0].input.occurredAt).toBe(new Date(2026, 10, 26).toISOString());
      expect(result.records[0].input.note).toBeUndefined();
      expect(result.records[0].input.tags).toEqual([]);
    }
  });

  it('reports row-level validation errors without preparing invalid records', () => {
    const rawRow = (change: (row: string[]) => void) => {
      const row = rowStrings(exportRow());
      change(row);
      return row;
    };
    const result = prepareRows([
      rawRow((row) => {
        row[0] = '2026-02-30';
      }),
      rawRow((row) => {
        row[2] = 'unknown';
      }),
      rawRow((row) => {
        row[3] = '-1';
      }),
      rawRow((row) => {
        row[4] = 'XYZ';
      }),
      rawRow((row) => {
        row[5] = 'Missing';
      }),
      rawRow((row) => {
        row[2] = 'income';
      }),
      rawRow((row) => {
        row[2] = 'transfer';
        row[6] = '';
      }),
      rawRow((row) => {
        row[2] = 'transfer';
        row[6] = 'Cash';
      }),
      rawRow((row) => {
        row[10] = 'crypto';
      }),
    ]);

    expect(result.records).toEqual([]);
    expect(result.errors.map((item) => item.row)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(result.errors.flatMap((item) => item.errors)).toEqual(
      expect.arrayContaining([
        'INVALID_DATE',
        'INVALID_TYPE',
        'INVALID_AMOUNT',
        'UNSUPPORTED_CURRENCY',
        'WALLET_NOT_FOUND',
        'CATEGORY_KIND_MISMATCH',
        'DESTINATION_REQUIRED',
        'SAME_WALLET',
        'INVALID_PAYMENT_METHOD',
      ]),
    );
  });

  it('skips deterministic duplicates already stored and repeated within the file', () => {
    const existing = transaction({ note: 'Lunch' });
    const duplicateOfExisting = prepare([exportRow()], [existing]);
    expect(duplicateOfExisting.records).toEqual([]);
    expect(duplicateOfExisting.skippedCount).toBe(1);
    expect(duplicateOfExisting.skippedRows).toEqual([2]);

    const repeatedInFile = prepare([exportRow(), exportRow()]);
    expect(repeatedInFile.records).toHaveLength(1);
    expect(repeatedInFile.skippedCount).toBe(1);
    expect(repeatedInFile.skippedRows).toEqual([3]);
  });

  it('accepts ISO and local dates while rejecting impossible calendar dates', () => {
    expect(parsePortabilityDate('2026-11-26', '10:15:30.000Z')).toBe('2026-11-26T10:15:30.000Z');
    expect(parsePortabilityDate('2026-11-26T10:15:30+07:00')).toBe('2026-11-26T03:15:30.000Z');
    expect(parsePortabilityDate('2026-11-26 10:15')).toBe(
      new Date(2026, 10, 26, 10, 15).toISOString(),
    );
    expect(parsePortabilityDate('2026-02-29')).toBeNull();
    expect(parsePortabilityDate('2026-13-01')).toBeNull();
  });
});
