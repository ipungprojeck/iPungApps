import type { Category } from '@/types';

export interface CategoryTreeRow {
  category: Category;
  depth: number;
}

export function sortCategories(categories: readonly Category[]): Category[] {
  return [...categories].sort(
    (left, right) =>
      (left.sortOrder ?? 0) - (right.sortOrder ?? 0) ||
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  );
}

export function getDescendantIds(categories: readonly Category[], categoryId: string): Set<string> {
  const childrenByParent = new Map<string, Category[]>();
  for (const category of categories) {
    if (!category.parentId) continue;
    const siblings = childrenByParent.get(category.parentId) ?? [];
    siblings.push(category);
    childrenByParent.set(category.parentId, siblings);
  }

  const descendants = new Set<string>();
  const pending = [categoryId];
  while (pending.length > 0) {
    const parentId = pending.pop();
    if (!parentId) continue;
    for (const child of childrenByParent.get(parentId) ?? []) {
      if (descendants.has(child.id)) continue;
      descendants.add(child.id);
      pending.push(child.id);
    }
  }
  return descendants;
}

export function buildCategoryTree(categories: readonly Category[]): CategoryTreeRow[] {
  const sorted = sortCategories(categories);
  const ids = new Set(sorted.map((category) => category.id));
  const childrenByParent = new Map<string, Category[]>();
  const roots: Category[] = [];

  for (const category of sorted) {
    if (!category.parentId || !ids.has(category.parentId)) {
      roots.push(category);
      continue;
    }
    const siblings = childrenByParent.get(category.parentId) ?? [];
    siblings.push(category);
    childrenByParent.set(category.parentId, siblings);
  }

  const rows: CategoryTreeRow[] = [];
  const visited = new Set<string>();
  const visit = (category: Category, depth: number) => {
    if (visited.has(category.id)) return;
    visited.add(category.id);
    rows.push({ category, depth });
    for (const child of childrenByParent.get(category.id) ?? []) visit(child, depth + 1);
  };

  for (const root of roots) visit(root, 0);
  for (const category of sorted) visit(category, 0);
  return rows;
}

export function getCategorySiblings(
  categories: readonly Category[],
  category: Category,
): Category[] {
  return sortCategories(
    categories.filter(
      (item) => item.kind === category.kind && (item.parentId ?? '') === (category.parentId ?? ''),
    ),
  );
}
