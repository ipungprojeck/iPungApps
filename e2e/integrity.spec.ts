import { expect, test } from '@playwright/test';
import {
  addIncomeOrExpense,
  addTransfer,
  makeAccount,
  registerAccount,
  setLanguage,
} from './helpers';

const amount = (value: string) => new RegExp(`Rp\\s?${value}`);

test('wallet balances follow transaction create, edit, and delete', async ({ page }) => {
  test.setTimeout(120_000);
  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');

  await addIncomeOrExpense(page, 'income', '250000', 'Integrity income');
  await addTransfer(page, '100000', 'Integrity transfer');

  await page.goto('/wallets');
  const cashCard = () =>
    page
      .locator('#main-content li')
      .filter({ has: page.getByRole('heading', { name: 'Cash', exact: true }) });
  const eWalletCard = () =>
    page
      .locator('#main-content li')
      .filter({ has: page.getByRole('heading', { name: 'E-wallet', exact: true }) });

  await expect(cashCard()).toContainText(amount('150,000'));
  await expect(eWalletCard()).toContainText(amount('100,000'));

  await page.goto('/transactions');
  const incomeRow = page.locator('#main-content article').filter({ hasText: 'Integrity income' });
  await incomeRow.getByRole('button', { name: 'Edit transaction' }).click();
  const editor = page.getByRole('dialog');
  await editor.locator('#transaction-amount').fill('300000');
  await editor.locator('button[type="submit"]').click();
  await expect(
    page.locator('[data-sonner-toast]').filter({ hasText: 'Transaction updated' }).first(),
  ).toBeVisible({ timeout: 15_000 });

  await page.goto('/wallets');
  await expect(cashCard()).toContainText(amount('200,000'));
  await expect(eWalletCard()).toContainText(amount('100,000'));

  await page.goto('/transactions');
  const transferRow = page
    .locator('#main-content article')
    .filter({ hasText: 'Integrity transfer' });
  await transferRow.getByRole('button', { name: 'Delete transaction' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(
    page.locator('[data-sonner-toast]').filter({ hasText: 'Transaction deleted' }).first(),
  ).toBeVisible({ timeout: 15_000 });

  await page.goto('/wallets');
  await expect(cashCard()).toContainText(amount('300,000'));
  await expect(eWalletCard()).toContainText(amount('0'));

  await page.goto('/');
  await expect(page.locator('#main-content')).toContainText(amount('300,000'));
  await expect(page.locator('#main-content')).not.toContainText('Integrity transfer');

  await page.goto('/transactions');
  await expect(page.locator('#main-content')).not.toContainText('Integrity transfer');
});
