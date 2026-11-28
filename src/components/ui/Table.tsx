import type { TFunction } from 'i18next';
import { isValidElement, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMoney } from '@/hooks/useMoney';
import { cn } from '@/lib/utils';
import { EmptyState } from './EmptyState';

export interface TableColumn<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: 'left' | 'center' | 'right';
  className?: string;
  hideOnMobile?: boolean;
}

export interface ResponsiveTableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  getRowId: (row: T) => React.Key;
  caption?: string;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  className?: string;
}

const alignStyles = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
} as const;

function nodeToText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeToText).join(' ').trim();
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeToText(node.props.children);
  return '';
}

function describeRow<T>(
  row: T,
  rowIndex: number,
  columns: TableColumn<T>[],
  t: TFunction,
  formatNumber: (value: number, maximumFractionDigits?: number) => string,
) {
  const description = columns
    .map((column) => {
      const label = nodeToText(column.header) || column.key;
      const value = nodeToText(column.cell(row));
      return value ? `${label}: ${value}` : '';
    })
    .filter(Boolean)
    .join(', ');
  const rowNumber = formatNumber(rowIndex + 1, 0);

  return description
    ? t('table.rowDescription', { row: rowNumber, description })
    : t('table.row', { row: rowNumber });
}

function isNestedInteraction(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'a, button, input, select, textarea, [role="button"], [role="link"], [role="tab"]',
      ),
    )
  );
}

function handleRowKeyDown<T>(
  event: KeyboardEvent<HTMLElement>,
  row: T,
  onRowClick?: (row: T) => void,
) {
  if (!onRowClick || event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    onRowClick(row);
  }
}

export function ResponsiveTable<T>({
  columns,
  data,
  getRowId,
  caption,
  emptyMessage,
  onRowClick,
  className,
}: ResponsiveTableProps<T>) {
  const { t } = useTranslation();
  const { formatNumber } = useMoney();
  const resolvedCaption = caption ?? t('table.records');
  const resolvedEmptyMessage = emptyMessage ?? t('table.empty');

  if (data.length === 0) {
    return <EmptyState title={resolvedEmptyMessage} className={cn('shadow-none', className)} />;
  }

  const mobileColumns = columns.filter((column) => !column.hideOnMobile);

  return (
    <div className={cn('space-y-4', className)}>
      <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-card md:block">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <caption className="sr-only">{resolvedCaption}</caption>
          <thead>
            <tr className="border-b border-line bg-surface-muted/60">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    'px-4 py-3.5 font-semibold text-content-muted',
                    alignStyles[column.align ?? 'left'],
                    column.hideOnMobile && 'hidden md:table-cell',
                    column.className,
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, rowIndex) => (
              <tr
                key={getRowId(row)}
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={
                  onRowClick ? describeRow(row, rowIndex, columns, t, formatNumber) : undefined
                }
                onClick={
                  onRowClick
                    ? (event) => {
                        if (!isNestedInteraction(event.target)) onRowClick(row);
                      }
                    : undefined
                }
                onKeyDown={
                  onRowClick ? (event) => handleRowKeyDown(event, row, onRowClick) : undefined
                }
                className={cn(
                  'border-b border-line-subtle last:border-0',
                  onRowClick &&
                    'cursor-pointer transition-colors duration-200 hover:bg-surface-muted/70 active:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none',
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      'px-4 py-4 align-middle text-content',
                      alignStyles[column.align ?? 'left'],
                      column.hideOnMobile && 'hidden md:table-cell',
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 md:hidden">
        {data.map((row, rowIndex) => (
          <article
            key={getRowId(row)}
            role={onRowClick ? 'button' : undefined}
            tabIndex={onRowClick ? 0 : undefined}
            aria-label={
              onRowClick ? describeRow(row, rowIndex, mobileColumns, t, formatNumber) : undefined
            }
            onClick={
              onRowClick
                ? (event) => {
                    if (!isNestedInteraction(event.target)) onRowClick(row);
                  }
                : undefined
            }
            onKeyDown={onRowClick ? (event) => handleRowKeyDown(event, row, onRowClick) : undefined}
            className={cn(
              'rounded-2xl border border-line bg-surface p-4 shadow-card',
              onRowClick &&
                'cursor-pointer transition-[transform,box-shadow] duration-200 ease-premium hover:-translate-y-0.5 hover:shadow-soft active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none',
            )}
          >
            <dl className="divide-y divide-line-subtle">
              {mobileColumns.map((column) => (
                <div
                  key={column.key}
                  className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
                >
                  <dt
                    className={cn(
                      'shrink-0 text-sm text-content-muted',
                      alignStyles[column.align ?? 'left'],
                      column.className,
                    )}
                  >
                    {column.header}
                  </dt>
                  <dd
                    className={cn(
                      'min-w-0 break-words text-right text-sm font-medium text-content',
                      column.align === 'center' && 'text-center',
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </div>
  );
}
