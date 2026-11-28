import { db } from '@/db';
import { FinanceError } from '@/lib/finance-errors';
import type { Category, CategoryKind } from '@/types';

export interface CategoryInput {
  name: string;
  kind: CategoryKind;
  color: string;
  icon?: string | undefined;
  parentId?: string | undefined;
}

function now(): string {
  return new Date().toISOString();
}

async function validateParent(
  userId: string,
  parentId: string | undefined,
  kind: CategoryKind,
  currentId?: string,
): Promise<void> {
  if (!parentId) return;
  let parent = await db.categories.get(parentId);
  const visited = new Set<string>();
  while (parent) {
    if (
      parent.userId !== userId ||
      parent.deletedAt ||
      parent.kind !== kind ||
      parent.id === currentId
    ) {
      throw new FinanceError('CATEGORY_PARENT_INVALID');
    }
    if (visited.has(parent.id)) throw new FinanceError('CATEGORY_PARENT_INVALID');
    visited.add(parent.id);
    parent = parent.parentId ? await db.categories.get(parent.parentId) : undefined;
  }
  if (!visited.size) throw new FinanceError('CATEGORY_PARENT_INVALID');
}

export async function createCategory(userId: string, input: CategoryInput): Promise<Category> {
  await validateParent(userId, input.parentId, input.kind);
  const siblings = await db.categories
    .where('[userId+kind]')
    .equals([userId, input.kind])
    .filter(
      (category) => !category.deletedAt && (category.parentId ?? '') === (input.parentId ?? ''),
    )
    .toArray();
  const timestamp = now();
  const category: Category = {
    id: crypto.randomUUID(),
    userId,
    ...input,
    isSystem: false,
    sortOrder: siblings.length,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.categories.add(category);
  return category;
}

export async function updateCategory(
  userId: string,
  categoryId: string,
  input: CategoryInput,
): Promise<Category> {
  return db.transaction('rw', db.categories, db.transactions, async () => {
    const category = await db.categories.get(categoryId);
    if (!category || category.userId !== userId || category.deletedAt) {
      throw new FinanceError('CATEGORY_NOT_FOUND');
    }
    await validateParent(userId, input.parentId, input.kind, category.id);
    if (category.kind !== input.kind) {
      const [children, transactions] = await Promise.all([
        db.categories.where('parentId').equals(category.id).count(),
        db.transactions.where('categoryId').equals(category.id).count(),
      ]);
      if (children > 0 || transactions > 0) throw new FinanceError('CATEGORY_KIND_MISMATCH');
    }
    const updated: Category = { ...category, ...input, updatedAt: now() };
    await db.categories.put(updated);
    return updated;
  });
}

export async function setCategoryArchived(
  userId: string,
  categoryId: string,
  archived: boolean,
): Promise<void> {
  const timestamp = now();
  await db.transaction('rw', db.categories, async () => {
    const category = await db.categories.get(categoryId);
    if (
      !category ||
      category.userId !== userId ||
      (archived && category.deletedAt) ||
      (!archived && !category.deletedAt)
    ) {
      throw new FinanceError('CATEGORY_NOT_FOUND');
    }
    const categories = await db.categories.where('userId').equals(userId).toArray();
    if (!archived && category.parentId) {
      const parent = categories.find((item) => item.id === category.parentId);
      if (!parent || parent.deletedAt) throw new FinanceError('CATEGORY_PARENT_INVALID');
    }
    if (!archived) {
      const active = { ...category };
      delete active.deletedAt;
      await db.categories.put({ ...active, updatedAt: timestamp });
      return;
    }

    const childrenByParent = new Map<string, string[]>();
    for (const item of categories) {
      if (!item.parentId) continue;
      const children = childrenByParent.get(item.parentId) ?? [];
      children.push(item.id);
      childrenByParent.set(item.parentId, children);
    }
    const ids = new Set<string>([categoryId]);
    const pending = [categoryId];
    while (pending.length > 0) {
      const parentId = pending.pop();
      if (!parentId) continue;
      for (const childId of childrenByParent.get(parentId) ?? []) {
        if (ids.has(childId)) continue;
        ids.add(childId);
        pending.push(childId);
      }
    }
    await Promise.all(
      [...ids].map((id) =>
        db.categories.update(id, { deletedAt: timestamp, updatedAt: timestamp }),
      ),
    );
  });
}

export async function reorderCategory(
  userId: string,
  categoryId: string,
  direction: -1 | 1,
): Promise<void> {
  const category = await db.categories.get(categoryId);
  if (!category || category.userId !== userId || category.deletedAt) {
    throw new FinanceError('CATEGORY_NOT_FOUND');
  }
  const siblings = await db.categories
    .where('[userId+kind]')
    .equals([userId, category.kind])
    .filter((item) => !item.deletedAt && (item.parentId ?? '') === (category.parentId ?? ''))
    .sortBy('sortOrder');
  const index = siblings.findIndex((item) => item.id === categoryId);
  const current = siblings[index];
  const target = siblings[index + direction];
  if (!current || !target) return;
  const timestamp = now();
  await db.transaction('rw', db.categories, async () => {
    await db.categories.update(categoryId, {
      sortOrder: target.sortOrder ?? 0,
      updatedAt: timestamp,
    });
    await db.categories.update(target.id, {
      sortOrder: current.sortOrder ?? 0,
      updatedAt: timestamp,
    });
  });
}
