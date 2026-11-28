import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { getDefaultLabel } from '@/lib/defaults';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { createCategory, updateCategory, type CategoryInput } from '@/lib/category-service';
import { useAuthStore } from '@/store/authStore';
import type { Category, CategoryKind } from '@/types';
import { FinanceColorPicker, FinanceIconPicker } from '@/features/finance-shared/FinanceVisuals';
import { financeColorOptions } from '@/features/finance-shared/financeOptions';
import { buildCategoryTree, getDescendantIds } from './categoryTree';

const categoryKinds: CategoryKind[] = ['income', 'expense'];

function createCategorySchema(forbiddenParentIds: ReadonlySet<string>) {
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(1, 'categories.validation.nameRequired')
        .max(60, 'categories.validation.nameTooLong'),
      kind: z.enum(categoryKinds),
      parentId: z.string().optional(),
      color: z.string().regex(/^#[0-9a-f]{6}$/i, 'categories.validation.colorRequired'),
      icon: z.string().min(1, 'categories.validation.iconRequired'),
    })
    .superRefine((values, context) => {
      if (values.parentId && forbiddenParentIds.has(values.parentId)) {
        context.addIssue({
          code: 'custom',
          path: ['parentId'],
          message: 'categories.validation.parentInvalid',
        });
      }
    });
}

type CategoryValues = z.infer<ReturnType<typeof createCategorySchema>>;

export interface CategoryEditorProps {
  open: boolean;
  categories: Category[];
  category?: Category;
  initialKind: CategoryKind;
  onClose: () => void;
}

export function CategoryEditor({
  open,
  categories,
  category,
  initialKind,
  onClose,
}: CategoryEditorProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const [serverError, setServerError] = useState<string>();
  const forbiddenParentIds = useMemo(
    () =>
      category
        ? new Set([category.id, ...getDescendantIds(categories, category.id)])
        : new Set<string>(),
    [categories, category],
  );
  const schema = useMemo(() => createCategorySchema(forbiddenParentIds), [forbiddenParentIds]);
  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CategoryValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: category ? getDefaultLabel(category.name, t) : '',
      kind: category?.kind ?? initialKind,
      parentId:
        category?.parentId &&
        categories.some(
          (item) =>
            item.id === category.parentId &&
            !item.deletedAt &&
            item.kind === category.kind &&
            !forbiddenParentIds.has(item.id),
        )
          ? category.parentId
          : '',
      color: category?.color ?? financeColorOptions[0],
      icon: category?.icon ?? 'circle',
    },
  });
  const kind = useWatch({ control, name: 'kind' });
  const errorProps = (message: string | undefined) => (message ? { error: t(message) } : {});
  const parentRows = useMemo(
    () =>
      buildCategoryTree(
        categories.filter(
          (item) => !item.deletedAt && item.kind === kind && !forbiddenParentIds.has(item.id),
        ),
      ),
    [categories, forbiddenParentIds, kind],
  );

  const submit = async (values: CategoryValues) => {
    if (!user) return;
    setServerError(undefined);
    const name =
      category && values.name === getDefaultLabel(category.name, t) ? category.name : values.name;
    const input: CategoryInput = {
      name,
      kind: values.kind,
      color: values.color,
      icon: values.icon,
      ...(values.parentId ? { parentId: values.parentId } : {}),
    };

    try {
      if (category) await updateCategory(user.id, category.id, input);
      else await createCategory(user.id, input);
      toast.success(t(category ? 'categories.updated' : 'categories.created'));
      onClose();
    } catch (error) {
      const messageKey = getFinanceErrorMessage(error);
      setServerError(messageKey);
      if (messageKey === 'finance.errors.CATEGORY_PARENT_INVALID') {
        setError('parentId', { type: 'server', message: messageKey });
      }
      if (messageKey === 'finance.errors.CATEGORY_KIND_MISMATCH') {
        setError('kind', { type: 'server', message: messageKey });
      }
      toast.error(t(messageKey));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t(category ? 'categories.editTitle' : 'categories.createTitle')}
      description={t(category ? 'categories.editDescription' : 'categories.createDescription')}
      size="lg"
    >
      <form className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
        {serverError && (
          <p
            role="alert"
            className="rounded-xl border border-expense-200 bg-expense-50 px-4 py-3 text-sm text-expense-700 dark:border-expense-500/30 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {t(serverError)}
          </p>
        )}
        <Input
          id="category-name"
          label={t('categories.name')}
          placeholder={t('categories.namePlaceholder')}
          maxLength={60}
          autoComplete="off"
          autoFocus
          required
          {...errorProps(errors.name?.message)}
          {...register('name')}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            id="category-kind"
            label={t('categories.kind')}
            options={categoryKinds.map((item) => ({
              value: item,
              label: t(`categories.kinds.${item}`),
            }))}
            {...errorProps(errors.kind?.message)}
            {...register('kind')}
            onChange={(event) => {
              register('kind').onChange(event);
              setValue('parentId', '', { shouldValidate: true });
            }}
          />
          <Select
            id="category-parent"
            label={t('categories.parent')}
            hint={t('categories.parentHint')}
            {...errorProps(errors.parentId?.message)}
            {...register('parentId')}
          >
            <option value="">{t('categories.noParent')}</option>
            {parentRows.map(({ category: parent, depth }) => (
              <option key={parent.id} value={parent.id}>
                {`${depth > 0 ? '— '.repeat(Math.min(depth, 3)) : ''}${getDefaultLabel(parent.name, t)}`}
              </option>
            ))}
          </Select>
        </div>

        <Controller
          control={control}
          name="icon"
          render={({ field }) => (
            <FinanceIconPicker
              namespace="categories"
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              {...errorProps(errors.icon?.message)}
            />
          )}
        />
        <Controller
          control={control}
          name="color"
          render={({ field }) => (
            <FinanceColorPicker
              namespace="categories"
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              {...errorProps(errors.color?.message)}
            />
          )}
        />

        <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {t(category ? 'common.save' : 'categories.create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
