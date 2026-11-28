import { useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { Archive, Pencil, Plus, RotateCcw, Tags } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tabs } from '@/components/ui/Tabs';
import { db } from '@/db';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getDefaultLabel } from '@/lib/defaults';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { reorderCategory, setCategoryArchived } from '@/lib/category-service';
import { useAuthStore } from '@/store/authStore';
import type { Category, CategoryKind } from '@/types';
import { FinanceIcon, FinanceOrderControls } from '@/features/finance-shared/FinanceVisuals';
import { CategoryEditor } from './CategoryEditor';
import { buildCategoryTree, getCategorySiblings, type CategoryTreeRow } from './categoryTree';

interface CategoryRowProps {
  row: CategoryTreeRow;
  categories: Category[];
  archived: boolean;
  busy: boolean;
  movingDirection?: -1 | 1 | undefined;
  onEdit: (category: Category) => void;
  onArchive: (category: Category) => void;
  onRestore: (category: Category) => void;
  onMove: (category: Category, direction: -1 | 1) => void;
}

function CategoryRow({
  row,
  categories,
  archived,
  busy,
  movingDirection,
  onEdit,
  onArchive,
  onRestore,
  onMove,
}: CategoryRowProps) {
  const { t } = useTranslation();
  const { category, depth } = row;
  const label = getDefaultLabel(category.name, t);
  const siblings = getCategorySiblings(categories, category);
  const siblingIndex = siblings.findIndex((item) => item.id === category.id);

  return (
    <Card variant={archived ? 'muted' : 'default'} className="min-w-0 p-4">
      <div className="min-w-0" style={{ marginInlineStart: `${Math.min(depth, 3) * 0.75}rem` }}>
        <div className="flex min-w-0 items-start gap-3">
          <FinanceIcon name={category.icon} color={category.color} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="min-w-0 max-w-full break-words text-sm font-semibold text-content">
                {label}
              </h3>
              <Badge variant={category.isSystem ? 'primary' : 'neutral'} size="sm">
                {t(category.isSystem ? 'categories.system' : 'categories.custom')}
              </Badge>
              {archived && (
                <Badge variant="neutral" size="sm">
                  {t('categories.archived')}
                </Badge>
              )}
            </div>
            {depth > 0 && (
              <p className="mt-1 text-xs text-content-muted">{t('categories.subcategory')}</p>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
          {archived ? (
            <span className="text-xs text-content-muted">{t('categories.historyRetained')}</span>
          ) : (
            <FinanceOrderControls
              canMoveUp={siblingIndex > 0}
              canMoveDown={siblingIndex >= 0 && siblingIndex < siblings.length - 1}
              onMove={(direction) => onMove(category, direction)}
              upLabel={t('categories.moveUp', { name: label })}
              downLabel={t('categories.moveDown', { name: label })}
              disabled={busy}
              movingDirection={movingDirection}
            />
          )}
          <div className="flex shrink-0 items-center gap-1">
            {!archived && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('categories.edit', { name: label })}
                title={t('categories.edit', { name: label })}
                disabled={busy}
                onClick={() => onEdit(category)}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={t(archived ? 'categories.restore' : 'categories.archive', {
                name: label,
              })}
              title={t(archived ? 'categories.restore' : 'categories.archive', {
                name: label,
              })}
              disabled={busy}
              onClick={() => (archived ? onRestore(category) : onArchive(category))}
            >
              {archived ? (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Archive className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

interface CategoryListProps extends Omit<
  CategoryRowProps,
  'row' | 'categories' | 'movingDirection'
> {
  categories: Category[];
  movingId?: string | undefined;
  movingDirection?: -1 | 1 | undefined;
  label: string;
}

function CategoryList({
  categories,
  archived,
  busy,
  movingId,
  movingDirection,
  label,
  onEdit,
  onArchive,
  onRestore,
  onMove,
}: CategoryListProps) {
  const reduceMotion = useReducedMotion();
  const rows = useMemo(() => buildCategoryTree(categories), [categories]);

  return (
    <MotionConfig reducedMotion="user">
      <motion.ul layout aria-label={label} className="grid min-w-0 gap-3">
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map((row) => (
            <motion.li
              key={row.category.id}
              layout
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              {...(!reduceMotion ? { exit: { opacity: 0, scale: 0.98 } } : {})}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="min-w-0"
            >
              <CategoryRow
                row={row}
                categories={categories}
                archived={archived}
                busy={busy}
                movingDirection={movingId === row.category.id ? movingDirection : undefined}
                onEdit={onEdit}
                onArchive={onArchive}
                onRestore={onRestore}
                onMove={onMove}
              />
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>
    </MotionConfig>
  );
}

export default function CategoriesPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const [activeKind, setActiveKind] = useState<CategoryKind>('income');
  const [creatingKind, setCreatingKind] = useState<CategoryKind>();
  const [editingCategory, setEditingCategory] = useState<Category>();
  const [archiveTarget, setArchiveTarget] = useState<Category>();
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string>();
  const [moving, setMoving] = useState<{ id: string; direction: -1 | 1 }>();

  useDocumentTitle(t('categories.title'));

  const categories = useLiveQuery<Category[]>(async () => {
    if (!user) return [];
    return db.categories.where('userId').equals(user.id).toArray();
  }, [user?.id]);
  const categoryList = useMemo(() => categories ?? [], [categories]);
  const activeCategories = useMemo(
    () => categoryList.filter((category) => !category.deletedAt),
    [categoryList],
  );
  const busy = archiveLoading || restoringId !== undefined || moving !== undefined;
  const editorOpen = creatingKind !== undefined || editingCategory !== undefined;

  const moveCategory = async (category: Category, direction: -1 | 1) => {
    if (!user) return;
    setMoving({ id: category.id, direction });
    try {
      await reorderCategory(user.id, category.id, direction);
      toast.success(t('categories.reordered'));
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setMoving(undefined);
    }
  };

  const restoreCategory = async (category: Category) => {
    if (!user) return;
    setRestoringId(category.id);
    try {
      await setCategoryArchived(user.id, category.id, false);
      toast.success(t('categories.restored'));
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setRestoringId(undefined);
    }
  };

  const archiveCategory = async () => {
    if (!user || !archiveTarget) return;
    setArchiveLoading(true);
    try {
      await setCategoryArchived(user.id, archiveTarget.id, true);
      toast.success(t('categories.archived'));
      setArchiveTarget(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setArchiveLoading(false);
    }
  };

  const renderPanel = (kind: CategoryKind) => {
    const active = activeCategories.filter((category) => category.kind === kind);
    const archived = categoryList.filter(
      (category) => category.kind === kind && category.deletedAt != null,
    );

    if (categories === undefined) {
      return (
        <div className="grid gap-3" role="status" aria-label={t('common.loading')}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-32 rounded-2xl" />
          ))}
        </div>
      );
    }

    return (
      <section aria-label={t(`categories.kinds.${kind}`)} className="min-w-0 space-y-6">
        {active.length === 0 ? (
          <EmptyState
            icon={Tags}
            title={t('categories.emptyTitle')}
            description={t('categories.emptyDescription')}
            action={
              <Button
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                disabled={busy}
                onClick={() => setCreatingKind(kind)}
              >
                {t('categories.addCategory')}
              </Button>
            }
          />
        ) : (
          <CategoryList
            categories={active}
            archived={false}
            busy={busy}
            movingId={moving?.id}
            movingDirection={moving?.direction}
            label={t('categories.activeListLabel', { kind: t(`categories.kinds.${kind}`) })}
            onEdit={setEditingCategory}
            onArchive={setArchiveTarget}
            onRestore={(category) => void restoreCategory(category)}
            onMove={(category, direction) => void moveCategory(category, direction)}
          />
        )}

        {archived.length > 0 && (
          <section aria-labelledby={`archived-${kind}`} className="min-w-0 space-y-3">
            <h2 id={`archived-${kind}`} className="text-sm font-semibold text-content">
              {t('categories.archivedCategories')}
            </h2>
            <CategoryList
              categories={archived}
              archived
              busy={busy}
              label={t('categories.archivedListLabel', { kind: t(`categories.kinds.${kind}`) })}
              onEdit={setEditingCategory}
              onArchive={setArchiveTarget}
              onRestore={(category) => void restoreCategory(category)}
              onMove={(category, direction) => void moveCategory(category, direction)}
            />
          </section>
        )}
      </section>
    );
  };

  if (!user) return null;

  return (
    <div
      className={
        embedded
          ? 'min-w-0'
          : 'mx-auto w-full min-w-0 max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10'
      }
    >
      {embedded ? (
        <div className="mb-4 flex justify-end">
          <Button
            className="w-full sm:w-auto"
            disabled={busy}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setCreatingKind(activeKind)}
          >
            {t('categories.addCategory')}
          </Button>
        </div>
      ) : (
        <header className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-title text-content">{t('categories.title')}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-muted">
              {t('categories.description')}
            </p>
          </div>
          <Button
            className="w-full sm:w-auto"
            disabled={busy}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setCreatingKind(activeKind)}
          >
            {t('categories.addCategory')}
          </Button>
        </header>
      )}

      <Tabs<CategoryKind>
        value={activeKind}
        onChange={setActiveKind}
        aria-label={t('categories.tabsLabel')}
        items={[
          { value: 'income', label: t('categories.kinds.income'), content: renderPanel('income') },
          {
            value: 'expense',
            label: t('categories.kinds.expense'),
            content: renderPanel('expense'),
          },
        ]}
      />

      {editorOpen && (
        <CategoryEditor
          open
          categories={categoryList}
          {...(editingCategory ? { category: editingCategory } : {})}
          initialKind={creatingKind ?? editingCategory?.kind ?? activeKind}
          onClose={() => {
            setCreatingKind(undefined);
            setEditingCategory(undefined);
          }}
        />
      )}

      <ConfirmDialog
        open={archiveTarget !== undefined}
        onClose={() => {
          if (!archiveLoading) setArchiveTarget(undefined);
        }}
        onConfirm={() => void archiveCategory()}
        title={t('categories.archiveTitle', {
          name: archiveTarget ? getDefaultLabel(archiveTarget.name, t) : '',
        })}
        description={t('categories.archiveDescription')}
        confirmLabel={t('categories.archiveConfirm')}
        loading={archiveLoading}
      />
    </div>
  );
}
