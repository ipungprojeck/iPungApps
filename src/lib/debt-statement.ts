import { getDebtBalance, getDebtDisplayStatus } from '@/lib/debt-calculations';
import type { Debt, DebtDisplayStatus, DebtPayment } from '@/types';

export interface DebtStatementLabels {
  appName: string;
  title: string;
  person: string;
  phone: string;
  generated: string;
  summary: string;
  totalRecords: string;
  totalPaid: string;
  outstanding: string;
  expectedProfit: string;
  realizedProfit: string;
  records: string;
  payments: string;
  noRecords: string;
  noPayments: string;
  columns: {
    date: string;
    product: string;
    amount: string;
    paid: string;
    remaining: string;
    status: string;
  };
}

export interface DebtStatementData {
  personName: string;
  phone?: string;
  debts: Debt[];
  paymentsByDebtId: Record<string, DebtPayment[]>;
  summaryMinor: {
    paid: number;
    outstanding: number;
    expectedProfit: number;
    realizedProfit: number;
  };
  today: string;
  labels: DebtStatementLabels;
  formatAmount: (amountMinor: number, currency: Debt['currency']) => string;
  formatTotal: (amountMinor: number) => string;
  formatDate: (value: string) => string;
  statusLabel: (status: DebtDisplayStatus) => string;
}

export function normalizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizePhoneForWhatsApp(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

function safeFileName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 48);
}

function statementFileName(personName: string, today: string): string {
  return `ipungapps-statement-${safeFileName(personName) || 'contact'}-${today}.pdf`;
}

export async function downloadDebtStatement(data: DebtStatementData): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const labels = data.labels;
  let y = margin;

  const ensureSpace = (height: number) => {
    if (y + height <= pageHeight - 18) return;
    doc.addPage();
    y = margin;
  };

  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(labels.appName, margin, 16);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(labels.title, margin, 24);
  doc.setFontSize(9);
  doc.text(
    labels.generated.replace('{{date}}', data.formatDate(data.today)),
    pageWidth - margin,
    24,
    { align: 'right' },
  );

  y = 44;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(data.personName, margin, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`${labels.phone}: ${data.phone || '-'}`, margin, y);
  y += 10;

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentWidth, 34, 3, 3, 'FD');
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(labels.summary, margin + 5, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const summary = [
    [labels.totalRecords, String(data.debts.length)],
    [labels.totalPaid, data.formatTotal(data.summaryMinor.paid)],
    [labels.outstanding, data.formatTotal(data.summaryMinor.outstanding)],
    [labels.expectedProfit, data.formatTotal(data.summaryMinor.expectedProfit)],
    [labels.realizedProfit, data.formatTotal(data.summaryMinor.realizedProfit)],
  ];
  summary.forEach(([label, value], index) => {
    const column = index < 3 ? 0 : 1;
    const row = index < 3 ? index : index - 3;
    const x = margin + 5 + column * (contentWidth / 2);
    doc.text(`${label}: ${value}`, x, y + 14 + row * 5);
  });
  y += 44;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(labels.records, margin, y);
  y += 7;

  const columns = [
    { label: labels.columns.date, width: 20 },
    { label: labels.columns.product, width: 54 },
    { label: labels.columns.amount, width: 28, align: 'right' as const },
    { label: labels.columns.paid, width: 26, align: 'right' as const },
    { label: labels.columns.remaining, width: 26, align: 'right' as const },
    { label: labels.columns.status, width: 24, align: 'right' as const },
  ];

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    let x = margin + 2;
    for (const column of columns) {
      if (column.align === 'right') {
        doc.text(column.label, x + column.width - 2, y + 4.6, { align: 'right' });
      } else {
        doc.text(column.label, x, y + 4.6);
      }
      x += column.width;
    }
    y += 9;
  };

  drawTableHeader();
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);

  if (data.debts.length === 0) {
    doc.setFontSize(9);
    doc.text(labels.noRecords, margin + 2, y);
    y += 8;
  }

  for (const debt of data.debts) {
    const payments = data.paymentsByDebtId[debt.id] ?? [];
    const balance = getDebtBalance(debt, payments);
    const status = getDebtDisplayStatus(debt, payments, data.today);
    const product = debt.productType || debt.description || labels.columns.product;
    const productLines = doc.splitTextToSize(product, 55) as string[];
    const rowHeight = Math.max(8, productLines.length * 4 + 4);
    ensureSpace(rowHeight + 4);
    let x = margin + 2;
    doc.setFontSize(8);
    doc.text(data.formatDate(debt.openedAt.slice(0, 10)), x, y + 4.6);
    x += columns[0]!.width;
    doc.text(productLines, x, y + 4.6);
    x += columns[1]!.width;
    doc.text(
      data.formatAmount(debt.originalAmountMinor, debt.currency),
      x + columns[2]!.width - 2,
      y + 4.6,
      {
        align: 'right',
      },
    );
    x += columns[2]!.width;
    doc.text(
      data.formatAmount(balance.paidMinor, debt.currency),
      x + columns[3]!.width - 2,
      y + 4.6,
      {
        align: 'right',
      },
    );
    x += columns[3]!.width;
    doc.text(
      data.formatAmount(balance.outstandingMinor, debt.currency),
      x + columns[4]!.width - 2,
      y + 4.6,
      { align: 'right' },
    );
    x += columns[4]!.width;
    doc.text(data.statusLabel(status), x + columns[5]!.width - 2, y + 4.6, { align: 'right' });
    y += rowHeight;
    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y - 1, pageWidth - margin, y - 1);
  }

  y += 6;
  ensureSpace(20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text(labels.payments, margin, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);

  let paymentCount = 0;
  for (const debt of data.debts) {
    const payments = [...(data.paymentsByDebtId[debt.id] ?? [])].sort((left, right) =>
      right.paidAt.localeCompare(left.paidAt),
    );
    for (const payment of payments) {
      ensureSpace(10);
      const product = debt.productType || debt.description || labels.columns.product;
      const text = `${data.formatDate(payment.paidAt.slice(0, 10))} · ${product} · ${data.formatAmount(payment.amountMinor, debt.currency)}${payment.note ? ` · ${payment.note}` : ''}`;
      const lines = doc.splitTextToSize(text, contentWidth - 4) as string[];
      doc.text(lines, margin + 2, y);
      y += lines.length * 4 + 2;
      paymentCount += 1;
    }
  }
  if (paymentCount === 0) doc.text(labels.noPayments, margin + 2, y);

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  doc.save(statementFileName(data.personName, data.today));
}
