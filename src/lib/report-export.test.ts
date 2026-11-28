import { describe, expect, it } from 'vitest';
import {
  createReportPdf,
  createReportXlsx,
  reportToCsv,
  type ReportExportModel,
} from './report-export';

const model: ReportExportModel = {
  fileName: 'report-2026-11',
  title: 'Income & expense report',
  subtitle: 'November 2026',
  generatedLabel: 'Generated 2026-11-28 10:00',
  summary: [
    { label: 'Income', value: 'Rp 1.000.000' },
    { label: 'Net', value: '=SUM(A1:A2)' },
  ],
  sections: [
    {
      title: 'Cashflow',
      columns: ['Date', 'Type', 'Amount'],
      rows: [
        ['2026-11-01', 'Income', 1_000_000],
        ['2026-11-02', 'Expense', '=1+1'],
      ],
      footer: ['Total', '', 1_000_002],
    },
    {
      title: 'Categories',
      columns: ['Category', 'Share'],
      rows: [['Food', '25%']],
    },
  ],
};

describe('report CSV export', () => {
  it('renders title, summary, sections, and footer with formula mitigation', () => {
    const csv = reportToCsv(model);

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('Income & expense report');
    expect(csv).toContain('November 2026');
    expect(csv).toContain('Generated 2026-11-28 10:00');
    expect(csv).toContain('Income,Rp 1.000.000');
    expect(csv).toContain("Net,'=SUM(A1:A2)");
    expect(csv).toContain('Cashflow');
    expect(csv).toContain('Date,Type,Amount');
    expect(csv).toContain("2026-11-02,Expense,'=1+1");
    expect(csv).toContain('Total,,1000002');
    expect(csv).toContain('Categories');
    expect(csv).toContain('Food,25%');
  });

  it('omits the subtitle row when absent', () => {
    const withoutSubtitle: ReportExportModel = { ...model };
    delete withoutSubtitle.subtitle;
    const csv = reportToCsv(withoutSubtitle);
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(lines[0]).toBe('Income & expense report');
    expect(lines[1]).toBe('Generated 2026-11-28 10:00');
  });
});

describe('report spreadsheet export', () => {
  it('produces a styled XLSX workbook with summary, sections, and footers', async () => {
    const blob = await createReportXlsx(model);
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    const ExcelJS = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet = workbook.getWorksheet('Report');
    expect(sheet).toBeDefined();
    expect(sheet?.getCell('A1').value).toBe('Income & expense report');
    expect(sheet?.getCell('A1').font).toMatchObject({ bold: true, size: 16 });
    expect(sheet?.getCell('A5').value).toBe('Income');
    expect(sheet?.getCell('B5').value).toBe('Rp 1.000.000');
    expect(sheet?.getCell('A8').value).toBe('Cashflow');
    expect(sheet?.getCell('A9').value).toBe('Date');
    expect(sheet?.getCell('C10').value).toBe(1_000_000);
    expect(sheet?.getCell('A12').value).toBe('Total');
    expect(sheet?.getCell('A12').font?.bold).toBe(true);
    expect(sheet?.getCell('A14').value).toBe('Categories');
    expect(sheet?.getCell('A16').value).toBe('Food');
    expect(sheet?.views[0]?.state).toBe('frozen');
  }, 15_000);
});

describe('report PDF export', () => {
  it('creates a non-empty PDF blob', async () => {
    const blob = await createReportPdf(model);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1_000);
    const header = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
    expect(header).toBe('%PDF-');
  }, 15_000);
});
