import type { CsvCell } from '@/lib/data-portability';
import { downloadBlob, mitigateFormulaInjection, stringifyCsv } from '@/lib/data-portability';

export interface ReportExportSection {
  title: string;
  columns: string[];
  rows: CsvCell[][];
  footer?: CsvCell[];
}

export interface ReportExportModel {
  fileName: string;
  title: string;
  subtitle?: string;
  generatedLabel: string;
  summary: Array<{ label: string; value: string }>;
  sections: ReportExportSection[];
}

function toCsvCell(cell: CsvCell): CsvCell {
  return typeof cell === 'string' ? mitigateFormulaInjection(cell) : cell;
}

export function reportToCsv(model: ReportExportModel): string {
  const rows: CsvCell[][] = [[model.title]];
  if (model.subtitle) rows.push([model.subtitle]);
  rows.push([model.generatedLabel]);
  rows.push([]);
  for (const item of model.summary) rows.push([item.label, toCsvCell(item.value)]);
  for (const section of model.sections) {
    rows.push([]);
    rows.push([section.title]);
    rows.push(section.columns.map(toCsvCell));
    for (const row of section.rows) rows.push(row.map(toCsvCell));
    if (section.footer) rows.push(section.footer.map(toCsvCell));
  }
  return stringifyCsv(rows);
}

export async function createReportXlsx(model: ReportExportModel): Promise<Blob> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'iPungApps';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Report', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  worksheet.addRow([model.title]);
  worksheet.getRow(1).font = { bold: true, size: 16 };
  if (model.subtitle) {
    worksheet.addRow([model.subtitle]);
    worksheet.getRow(2).font = { color: { argb: 'FF64748B' } };
  }
  worksheet.addRow([model.generatedLabel]);
  worksheet.getRow(3).font = { color: { argb: 'FF94A3B8' }, size: 10 };
  worksheet.addRow([]);

  for (const item of model.summary) {
    const row = worksheet.addRow([item.label, item.value]);
    row.getCell(1).font = { bold: true };
  }
  worksheet.addRow([]);

  for (const section of model.sections) {
    const titleRow = worksheet.addRow([section.title]);
    titleRow.font = { bold: true, size: 12 };
    const headerRow = worksheet.addRow(section.columns);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };
    });
    for (const row of section.rows) worksheet.addRow(row);
    if (section.footer) {
      const footerRow = worksheet.addRow(section.footer);
      footerRow.font = { bold: true };
    }
    worksheet.addRow([]);
  }

  worksheet.columns = (model.sections[0]?.columns ?? ['Report']).map((_, index) => ({
    width: index === 0 ? 28 : 18,
  }));

  const buffer = await workbook.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer as unknown as ArrayBuffer);
  return new Blob([bytes.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function sanitizePdfText(value: string): string {
  return value
    .replace(/[\u00a0\u2009\u202f]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\u00A0-\u024F]/g, '');
}

export async function createReportPdf(model: ReportExportModel): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (height: number) => {
    if (y + height <= pageHeight - 16) return;
    doc.addPage();
    y = margin;
  };

  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('iPungApps', margin, 13);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(sanitizePdfText(model.title), margin, 21);
  doc.setFontSize(8);
  doc.text(sanitizePdfText(model.generatedLabel), pageWidth - margin, 21, { align: 'right' });
  y = 38;

  doc.setTextColor(15, 23, 42);
  if (model.subtitle) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(sanitizePdfText(model.subtitle), margin, y);
    doc.setFont('helvetica', 'normal');
    y += 7;
  }

  if (model.summary.length > 0) {
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(
      margin,
      y,
      contentWidth,
      8 + Math.ceil(model.summary.length / 2) * 6,
      2,
      2,
      'F',
    );
    doc.setFontSize(9);
    model.summary.forEach((item, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      doc.text(
        sanitizePdfText(`${item.label}: ${item.value}`),
        margin + 4 + column * (contentWidth / 2),
        y + 6 + row * 6,
      );
    });
    y += 8 + Math.ceil(model.summary.length / 2) * 6 + 4;
  }

  for (const section of model.sections) {
    ensureSpace(28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 41, 59);
    doc.text(sanitizePdfText(section.title), margin, y);
    y += 6;

    const columnWeight = section.columns.map((_, index) => (index === 0 ? 2.2 : 1));
    const weightTotal = columnWeight.reduce((total, weight) => total + weight, 0);
    const widths = columnWeight.map((weight) => (contentWidth * weight) / weightTotal);

    const drawHeader = () => {
      doc.setFillColor(224, 231, 255);
      doc.rect(margin, y, contentWidth, 7, 'F');
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(55, 48, 163);
      let x = margin + 2;
      section.columns.forEach((column, index) => {
        doc.text(sanitizePdfText(column), x, y + 4.7, {
          maxWidth: (widths[index] ?? 20) - 3,
        });
        x += widths[index] ?? 20;
      });
      y += 8;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
    };

    drawHeader();
    doc.setFontSize(8);

    for (const row of section.rows) {
      const cells = row.map(
        (cell, index) =>
          doc.splitTextToSize(
            sanitizePdfText(cell == null ? '' : String(cell)),
            (widths[index] ?? 20) - 3,
          ) as string[],
      );
      const rowHeight = Math.max(7, ...cells.map((lines) => lines.length * 4)) + 2;
      ensureSpace(rowHeight);
      if (y === margin) drawHeader();
      let x = margin + 2;
      cells.forEach((lines, index) => {
        doc.text(lines, x, y + 4, { maxWidth: (widths[index] ?? 20) - 3 });
        x += widths[index] ?? 20;
      });
      y += rowHeight;
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y - 1, pageWidth - margin, y - 1);
    }

    if (section.footer) {
      ensureSpace(8);
      doc.setFont('helvetica', 'bold');
      let x = margin + 2;
      section.footer.forEach((cell, index) => {
        doc.text(sanitizePdfText(cell == null ? '' : String(cell)), x, y + 4, {
          maxWidth: (widths[index] ?? 20) - 3,
        });
        x += widths[index] ?? 20;
      });
      doc.setFont('helvetica', 'normal');
      y += 9;
    }
    y += 6;
  }

  return doc.output('blob');
}

export function downloadReportCsv(model: ReportExportModel): boolean {
  const csv = reportToCsv(model);
  return downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${model.fileName}.csv`);
}

export async function downloadReportXlsx(model: ReportExportModel): Promise<boolean> {
  const blob = await createReportXlsx(model);
  return downloadBlob(blob, `${model.fileName}.xlsx`);
}

export async function downloadReportPdf(model: ReportExportModel): Promise<boolean> {
  const blob = await createReportPdf(model);
  return downloadBlob(blob, `${model.fileName}.pdf`);
}
