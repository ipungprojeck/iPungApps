import { expect, test } from '@playwright/test';
import {
  addIncomeOrExpense,
  addTransfer,
  logout,
  makeAccount,
  registerAccount,
  setLanguage,
} from './helpers';

test('main user journey: register, transactions, backup restore, language, theme, logout', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const account = makeAccount();

  await test.step('register a new local account', async () => {
    await registerAccount(page, account);
    await setLanguage(page, 'en');
    await expect(page.getByText('Total balance').first()).toBeVisible();
  });

  await test.step('add income and verify balance', async () => {
    await addIncomeOrExpense(page, 'income', '250000', 'Smoke income');
    await expect(page.getByText(/Rp\s?250,000/).first()).toBeVisible();
    await page.goto('/transactions');
    await expect(page.getByText('Smoke income')).toHaveCount(1);
    await page.goto('/');
  });

  await test.step('transfer appears once and keeps the total balance', async () => {
    await addTransfer(page, '100000', 'Smoke transfer');
    await expect(page.getByText(/Rp\s?250,000/).first()).toBeVisible();
    await expect(page.getByText('Smoke transfer')).toHaveCount(1);
    await page.goto('/transactions');
    await expect(page.getByText('Smoke transfer')).toHaveCount(1);
  });

  await test.step('export a backup and restore it', async () => {
    await page.goto('/settings');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    const download = await downloadPromise;
    const backupPath = test.info().outputPath('backup.json');
    await download.saveAs(backupPath);

    await page.locator('input[type="file"][accept*="json"]').setInputFiles(backupPath);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Restore backup?')).toBeVisible();
    await dialog.getByRole('button', { name: 'Restore backup' }).click();
    await expect(
      page.locator('[data-sonner-toast]').filter({ hasText: 'Backup restored successfully' }),
    ).toBeVisible({ timeout: 20_000 });

    await page.goto('/transactions');
    await expect(page.getByText('Smoke income').first()).toBeVisible();
  });

  await test.step('reject an invalid backup file', async () => {
    await page.goto('/settings');
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"not":"a backup"}'),
    });
    await expect(
      page.locator('[data-sonner-toast]').filter({ hasText: 'The backup file is not valid.' }),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  await test.step('language switch applies and persists', async () => {
    await page.locator('header select').first().selectOption('id');
    await page.goto('/');
    await expect(page.getByText(/Total saldo/).first()).toBeVisible();
    await expect(page.locator('header select').first()).toHaveValue('id');
    await page.locator('header select').first().selectOption('en');
    await expect(page.getByText('Total balance').first()).toBeVisible();
  });

  await test.step('dark theme applies and persists', async () => {
    await page.getByRole('banner').getByRole('button', { name: 'Dark mode' }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(true);
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(true);
    await page.getByRole('banner').getByRole('button', { name: 'Light mode' }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(false);
  });

  await test.step('logout clears the session and protects routes', async () => {
    await logout(page);
    await page.goto('/transactions');
    await expect(page).toHaveURL(/\/auth/);
  });

  await test.step('login returns to the requested route', async () => {
    await page.fill('#login-identifier', account.username);
    await page.fill('#login-password', account.password);
    await page.evaluate(() =>
      document.querySelector<HTMLFormElement>('main form')?.requestSubmit(),
    );
    await expect(page).toHaveURL(/\/transactions/, { timeout: 30_000 });
    await expect(page.getByText('Smoke income').first()).toBeVisible();
  });

  test.info().annotations.push({
    type: 'account',
    description: `${account.username} / ${account.email}`,
  });
});

test('anonymous visit redirects protected routes to sign in', async ({ page }) => {
  await page.goto('/reports');
  await expect(page).toHaveURL(/\/auth/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/auth/);
  await expect(
    page.getByRole('heading', { name: /Welcome back|Selamat datang kembali/ }),
  ).toBeVisible();
});
