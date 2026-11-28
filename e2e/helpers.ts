import { expect, type Page } from '@playwright/test';

export interface TestAccount {
  name: string;
  email: string;
  username: string;
  password: string;
}

export function makeAccount(): TestAccount {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`.slice(
    -8,
  );
  return {
    name: 'QA Smoke',
    email: `qa.${stamp}@example.com`,
    username: `qa_${stamp}`,
    password: 'QaPass1234!',
  };
}

export async function waitForAuthScreen(page: Page): Promise<void> {
  await page.waitForSelector('#login-identifier', { timeout: 20_000 });
}

export async function registerAccount(page: Page, account: TestAccount): Promise<void> {
  await page.goto('/');
  await waitForAuthScreen(page);
  await page
    .getByRole('button', { name: /^(Daftar|Register)$/ })
    .first()
    .click();
  await page.fill('#register-name', account.name);
  await page.fill('#register-email', account.email);
  await page.fill('#register-username', account.username);
  await page.fill('#register-password', account.password);
  await page.fill('#register-confirm-password', account.password);
  await page.getByRole('checkbox').check();
  await page.locator('main form button[type="submit"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Akun dibuat|Account created/)).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: /Selesai|Done/ }).click();
  await expect(page.getByText(/Total balance|Total saldo/).first()).toBeVisible({
    timeout: 20_000,
  });
}

export async function login(page: Page, account: TestAccount): Promise<void> {
  await page.goto('/auth');
  await waitForAuthScreen(page);
  await page.fill('#login-identifier', account.username);
  await page.fill('#login-password', account.password);
  await page.evaluate(() => document.querySelector<HTMLFormElement>('main form')?.requestSubmit());
  await expect(page).not.toHaveURL(/\/auth/, { timeout: 30_000 });
}

export async function setLanguage(page: Page, code: 'en' | 'id'): Promise<void> {
  const returnTo = page.url();
  await page.goto('/settings?tab=currency');
  const group = page.getByRole('group', { name: /^(Language|Bahasa)$/ });
  const name = code === 'en' ? /(English|Inggris)/ : /(Bahasa Indonesia|Indonesian)/;
  const option = group.getByRole('button', { name });
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  const current = new URL(returnTo);
  await page.goto(current.pathname === '/auth' ? '/' : current.pathname + current.search);
}

export async function openQuickAction(page: Page, label: RegExp): Promise<void> {
  await page.getByRole('button', { name: label }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

export async function addIncomeOrExpense(
  page: Page,
  kind: 'income' | 'expense',
  amount: string,
  note: string,
): Promise<void> {
  await openQuickAction(page, kind === 'income' ? /^Add income$/ : /^Add expense$/);
  const dialog = page.getByRole('dialog');
  await dialog.locator('#transaction-amount').fill(amount);
  const wallet = dialog.locator('#transaction-wallet');
  if ((await wallet.inputValue()) === '') await wallet.selectOption({ index: 1 });
  const category = dialog.locator('#transaction-category');
  if ((await category.inputValue()) === '') await category.selectOption({ index: 1 });
  await dialog.locator('#transaction-note').fill(note);
  await dialog.locator('button[type="submit"]').click();
  await expect(
    page
      .locator('[data-sonner-toast]')
      .filter({ hasText: /created|dibuat/i })
      .first(),
  ).toBeVisible({
    timeout: 15_000,
  });
}

export async function addTransfer(page: Page, amount: string, note: string): Promise<void> {
  await openQuickAction(page, /^Transfer between wallets$/);
  const dialog = page.getByRole('dialog');
  await dialog.locator('#transaction-amount').fill(amount);
  await dialog.locator('#transaction-wallet').selectOption({ index: 1 });
  await dialog.locator('#transaction-destination-wallet').selectOption({ index: 2 });
  await dialog.locator('#transaction-note').fill(note);
  await dialog.locator('button[type="submit"]').click();
  await expect(
    page
      .locator('[data-sonner-toast]')
      .filter({ hasText: /created|dibuat/i })
      .first(),
  ).toBeVisible({
    timeout: 15_000,
  });
}

export async function logout(page: Page): Promise<void> {
  await page.goto('/settings');
  await page
    .locator('#main-content')
    .getByRole('button', { name: /^(Log out|Keluar)$/ })
    .click();
  await expect(page).toHaveURL(/\/auth/);
}

export async function gotoApp(page: Page, route: string): Promise<void> {
  await page.goto(route);
  await expect(page.locator('#main-content')).toBeVisible();
  await page.waitForTimeout(400);
}
