import { expect, test, type Page } from '@playwright/test';
import { makeAccount, registerAccount, setLanguage } from './helpers';

const mainRoutes = [
  { path: '/', label: 'Dashboard' },
  { path: '/transactions', label: 'Transactions' },
  { path: '/wallets', label: 'Wallets' },
  { path: '/planning', label: 'Planning' },
  { path: '/debts', label: 'Debts & receivables' },
  { path: '/business', label: 'Buy & sell' },
  { path: '/reports', label: 'Reports' },
  { path: '/settings', label: 'Settings' },
];

const routes = [
  '/',
  '/transactions',
  '/transactions?tab=recurring',
  '/transactions?tab=categories',
  '/wallets',
  '/planning',
  '/planning?tab=savings',
  '/debts',
  '/business',
  '/reports',
  '/settings',
  '/settings?tab=data',
  '/settings?tab=currency',
];

async function expectPageShown(page: Page) {
  await expect(page.locator('#main-content')).toBeVisible();
  await expect(page.locator('#main-content h1').first()).toBeVisible({ timeout: 5_000 });
  await expect
    .poll(
      () =>
        page
          .locator('#main-content .page-enter')
          .evaluate((element) => Number(getComputedStyle(element).opacity)),
      { timeout: 4_000 },
    )
    .toBe(1);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(1);
  const text = (await page.locator('#main-content').innerText()).trim();
  expect(text.length).toBeGreaterThan(20);
}

async function openMenu(page: Page) {
  await page.getByRole('banner').getByRole('button', { name: 'Open navigation' }).click();
  const drawer = page.getByRole('dialog', { name: 'Menu' });
  await expect(drawer).toBeVisible();
  return drawer;
}

async function openBell(page: Page) {
  await page
    .getByRole('banner')
    .getByRole('button', { name: /Notifications|reminders/ })
    .click();
  return page.getByRole('dialog', { name: 'Due date reminders' });
}

test('mobile header shows the full title and no preference selectors', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');

  for (const route of mainRoutes) {
    await page.goto(route.path);
    const banner = page.getByRole('banner');
    await expect(banner.getByText(route.label, { exact: true }).first()).toBeVisible();
    await expect(banner.getByText('Workspace', { exact: true })).toBeVisible();
    await expect(banner.locator('select')).toHaveCount(0);
    await expect(banner.getByRole('group')).toHaveCount(0);
    const subtitle = banner.getByText('Workspace', { exact: true });
    const clipped = await subtitle.evaluate(
      (element) => element.scrollWidth > element.clientWidth + 1,
    );
    expect(clipped, `subtitle is clipped on ${route.path}`).toBe(false);
    const title = banner.locator('p.line-clamp-2');
    expect(await title.evaluate((element) => element.clientHeight)).toBeLessThanOrEqual(40);
  }

  for (const width of [390, 412]) {
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/debts');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.locator('#main-content h1').first()).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `e2e/artifacts/header-${width}.png`,
      clip: { x: 0, y: 0, width, height: 72 },
    });
  }
});

test('mobile navigation renders every page immediately and resets scroll', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');
  await page.goto('/');
  await expectPageShown(page);

  const bottomBar = page.getByRole('navigation', { name: 'Mobile navigation' });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await bottomBar.getByRole('link', { name: 'Transactions' }).click();
  await expect(page).toHaveURL(/\/transactions$/);
  await expectPageShown(page);
  await bottomBar.getByRole('link', { name: 'Debts & receivables' }).click();
  await expect(page).toHaveURL(/\/debts$/);
  await expectPageShown(page);
  await bottomBar.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expectPageShown(page);

  for (const route of mainRoutes.filter(
    (item) => !['Dashboard', 'Transactions', 'Debts & receivables'].includes(item.label),
  )) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const drawer = await openMenu(page);
    await drawer.getByRole('link', { name: route.label }).click();
    await expect(page).toHaveURL(new RegExp(`${route.path.replace('/', '\\/')}$`));
    await expect(drawer).toBeHidden();
    await expectPageShown(page);
  }
});

test('menu drawer groups every remaining page and keeps all rows reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');
  await page.goto('/');
  const drawer = await openMenu(page);

  for (const group of ['Finance', 'Debt & business', 'Analysis', 'Account']) {
    await expect(drawer.getByText(group, { exact: true })).toBeVisible();
  }
  await page.screenshot({ path: 'e2e/artifacts/menu-390.png' });
  for (const label of ['Wallets', 'Planning', 'Buy & sell', 'Reports', 'Settings']) {
    const link = drawer.getByRole('link', { name: label });
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeVisible();
    const box = await link.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await drawer.getByRole('link', { name: 'Settings' }).scrollIntoViewIfNeeded();
  await drawer.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test('notification panel stays inside the viewport on mobile and desktop', async ({ page }) => {
  test.setTimeout(120_000);
  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  let panel = await openBell(page);
  await expect(panel).toBeVisible();
  await page.waitForTimeout(350);
  let box = await panel.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390.5);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844.5);
  await page.screenshot({ path: 'e2e/artifacts/notifications-390.png' });

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  panel = await openBell(page);
  await expect(panel).toBeVisible();
  await page.mouse.click(20, 24);
  await expect(panel).toBeHidden();

  panel = await openBell(page);
  await panel.getByRole('button', { name: 'Open debts & receivables' }).click();
  await expect(page).toHaveURL(/\/debts$/);
  await expect(panel).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  panel = await openBell(page);
  await expect(panel).toBeVisible();
  await page.waitForTimeout(300);
  box = await panel.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(16);
  expect(box!.x + box!.width).toBeLessThanOrEqual(1264);
  expect(box!.y).toBeGreaterThanOrEqual(16);
  expect(box!.y + box!.height).toBeLessThanOrEqual(784);
  await page.screenshot({ path: 'e2e/artifacts/notifications-1280.png' });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('legacy routes redirect to their merged pages', async ({ page }) => {
  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');
  const redirects = [
    ['/categories', /\/transactions\?tab=categories$/],
    ['/recurring', /\/transactions\?tab=recurring$/],
    ['/budgets', /\/planning\?tab=budgets$/],
    ['/savings', /\/planning\?tab=savings$/],
    ['/data', /\/settings\?tab=data$/],
    ['/settings/currencies', /\/settings\?tab=currency$/],
  ] as const;
  for (const [from, to] of redirects) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
    await expect(page.locator('#main-content h1').first()).toBeVisible();
  }
});

test('every route renders after a hard refresh at 390px', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');
  for (const route of routes) {
    await page.goto(route);
    await expectPageShown(page);
    await page.reload();
    await expectPageShown(page);
  }
});
