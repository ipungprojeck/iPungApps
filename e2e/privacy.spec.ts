import { expect, test } from '@playwright/test';
import {
  addIncomeOrExpense,
  login,
  makeAccount,
  logout,
  registerAccount,
  setLanguage,
} from './helpers';

test('balance visibility stays private across pages, reloads, settings, and sign-in', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const account = makeAccount();
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await registerAccount(page, account);
  await setLanguage(page, 'en');
  await addIncomeOrExpense(page, 'income', '250000', 'Privacy test income');

  const dashboardEye = () => page.getByRole('button', { name: /^(Hide|Show) balance$/ });
  const expectMoneyMasked = async () => {
    const amounts = page.locator('[data-money]');
    await expect(amounts.first()).toHaveAttribute('aria-label', 'Balance hidden');
    expect(
      await amounts.evaluateAll((elements) =>
        elements.every((element) => element.getAttribute('aria-label') === 'Balance hidden'),
      ),
    ).toBe(true);
  };

  await expect(page.getByRole('button', { name: 'Hide balance' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.waitForTimeout(600);
  const heroAmount = page.locator('[aria-live="polite"] [data-money]').first();
  const visibleWidth = await heroAmount.evaluate(
    (element) => element.getBoundingClientRect().width,
  );
  await page.getByRole('button', { name: 'Hide balance' }).click();
  await expect(page.getByRole('button', { name: 'Show balance' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectMoneyMasked();
  const hiddenWidth = await heroAmount.evaluate((element) => element.getBoundingClientRect().width);
  expect(Math.abs(hiddenWidth - visibleWidth)).toBeLessThanOrEqual(4);

  await page.goto('/wallets');
  await expectMoneyMasked();
  await page.goto('/settings');
  const privacySwitch = page.getByRole('switch', { name: 'Hide balances by default' });
  await expect(privacySwitch).toHaveAttribute('aria-checked', 'true');
  await privacySwitch.click();
  await expect(privacySwitch).toHaveAttribute('aria-checked', 'false');

  await page.goto('/');
  await expect(dashboardEye()).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Hide balance' }).click();
  await page.reload();
  await expectMoneyMasked();

  await logout(page);
  await login(page, account);
  await setLanguage(page, 'en');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Show balance' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectMoneyMasked();
  expect(consoleErrors).toEqual([]);
});
