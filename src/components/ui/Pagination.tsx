import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMoney } from '@/hooks/useMoney';
import { cn } from '@/lib/utils';
import { Button } from './Button';

export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  siblingCount?: number;
  className?: string;
}

type PageItem = number | 'start-ellipsis' | 'end-ellipsis';

interface PageListProps {
  items: PageItem[];
  currentPage: number;
  onSelect: (page: number) => void;
  className?: string;
}

function pageRange(start: number, end: number) {
  const pages: number[] = [];
  for (let page = start; page <= end; page += 1) pages.push(page);
  return pages;
}

function getPageItems(currentPage: number, pageCount: number, siblingCount: number): PageItem[] {
  if (pageCount === 0) return [];

  const totalPageNumbers = siblingCount * 2 + 5;
  if (totalPageNumbers >= pageCount) return pageRange(1, pageCount);

  const leftSiblingIndex = Math.max(currentPage - siblingCount, 1);
  const rightSiblingIndex = Math.min(currentPage + siblingCount, pageCount);
  const showLeftEllipsis = leftSiblingIndex > 2;
  const showRightEllipsis = rightSiblingIndex < pageCount - 1;

  if (!showLeftEllipsis && showRightEllipsis) {
    const leftItemCount = 3 + siblingCount * 2;
    return [...pageRange(1, leftItemCount), 'end-ellipsis', pageCount];
  }

  if (showLeftEllipsis && !showRightEllipsis) {
    const rightItemCount = 3 + siblingCount * 2;
    return [1, 'start-ellipsis', ...pageRange(pageCount - rightItemCount + 1, pageCount)];
  }

  return [
    1,
    'start-ellipsis',
    ...pageRange(leftSiblingIndex, rightSiblingIndex),
    'end-ellipsis',
    pageCount,
  ];
}

function PageList({ items, currentPage, onSelect, className }: PageListProps) {
  const { t } = useTranslation();
  const { formatNumber } = useMoney();

  return (
    <div className={cn('flex items-center gap-1', className)}>
      {items.map((item) =>
        typeof item === 'number' ? (
          <Button
            key={item}
            type="button"
            size="icon"
            variant={item === currentPage ? 'primary' : 'ghost'}
            aria-label={t('pagination.goToPage', { page: formatNumber(item, 0) })}
            aria-current={item === currentPage ? 'page' : undefined}
            onClick={() => onSelect(item)}
            className="h-10 w-10 p-0 text-sm tabular-nums"
          >
            {formatNumber(item, 0)}
          </Button>
        ) : (
          <span
            key={item}
            aria-hidden="true"
            className="flex h-10 w-6 items-center justify-center text-content-muted"
          >
            &hellip;
          </span>
        ),
      )}
    </div>
  );
}

export function Pagination({
  page,
  pageCount,
  onPageChange,
  siblingCount = 1,
  className,
}: PaginationProps) {
  const { t } = useTranslation();
  const { formatNumber } = useMoney();
  const totalPages = Number.isFinite(pageCount) ? Math.max(0, Math.floor(pageCount)) : 0;
  const requestedPage = Number.isFinite(page) ? Math.floor(page) : 1;
  const currentPage = totalPages === 0 ? 0 : Math.min(Math.max(requestedPage, 1), totalPages);
  const siblings = Number.isFinite(siblingCount) ? Math.max(0, Math.floor(siblingCount)) : 1;

  const changePage = (nextPage: number) => {
    if (totalPages === 0 || !Number.isFinite(nextPage)) return;
    const clampedPage = Math.min(Math.max(Math.floor(nextPage), 1), totalPages);
    if (clampedPage !== currentPage) onPageChange(clampedPage);
  };

  return (
    <nav
      aria-label={t('pagination.label')}
      className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-3', className)}
    >
      <p className="text-sm font-medium tabular-nums text-content-muted" aria-live="polite">
        {t('pagination.status', {
          page: formatNumber(currentPage, 0),
          pageCount: formatNumber(totalPages, 0),
        })}
      </p>
      <div className="flex items-center gap-1 sm:gap-2">
        <Button
          type="button"
          size="icon"
          variant="secondary"
          aria-label={t('common.previous')}
          disabled={currentPage <= 1}
          onClick={() => changePage(currentPage - 1)}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <PageList
          items={getPageItems(currentPage, totalPages, 0)}
          currentPage={currentPage}
          onSelect={changePage}
          className="sm:hidden"
        />
        <PageList
          items={getPageItems(currentPage, totalPages, siblings)}
          currentPage={currentPage}
          onSelect={changePage}
          className="hidden sm:flex"
        />
        <Button
          type="button"
          size="icon"
          variant="secondary"
          aria-label={t('common.next')}
          disabled={currentPage >= totalPages}
          onClick={() => changePage(currentPage + 1)}
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
