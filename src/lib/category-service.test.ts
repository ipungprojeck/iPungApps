import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { createCategory, setCategoryArchived } from '@/lib/category-service';

const userId = 'user-1';

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('category hierarchy archiving', () => {
  it('archives every descendant and restores parents before children', async () => {
    const parent = await createCategory(userId, {
      name: 'Food',
      kind: 'expense',
      color: '#10b981',
    });
    const child = await createCategory(userId, {
      name: 'Dining',
      kind: 'expense',
      color: '#10b981',
      parentId: parent.id,
    });
    const grandchild = await createCategory(userId, {
      name: 'Restaurants',
      kind: 'expense',
      color: '#10b981',
      parentId: child.id,
    });

    await setCategoryArchived(userId, parent.id, true);
    for (const id of [parent.id, child.id, grandchild.id]) {
      expect((await db.categories.get(id))?.deletedAt).toBeTruthy();
    }

    await expect(setCategoryArchived(userId, child.id, false)).rejects.toMatchObject({
      code: 'CATEGORY_PARENT_INVALID',
    });
    await setCategoryArchived(userId, parent.id, false);
    expect((await db.categories.get(parent.id))?.deletedAt).toBeUndefined();
    expect((await db.categories.get(child.id))?.deletedAt).toBeTruthy();

    await setCategoryArchived(userId, child.id, false);
    expect((await db.categories.get(child.id))?.deletedAt).toBeUndefined();
    expect((await db.categories.get(grandchild.id))?.deletedAt).toBeTruthy();

    await setCategoryArchived(userId, grandchild.id, false);
    expect((await db.categories.get(grandchild.id))?.deletedAt).toBeUndefined();
  });
});
