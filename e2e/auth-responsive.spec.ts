import { expect, test } from '@playwright/test';
import { makeAccount } from './helpers';

const widths = [320, 360, 390, 412, 768, 1440] as const;

async function expectNoHorizontalOverflow(page: import('@playwright/test').Page) {
  const report = await page.evaluate(() => {
    const root = document.documentElement;
    const offenders = [...document.querySelectorAll<HTMLElement>('*')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.right > root.clientWidth + 1;
      })
      .map((element) => ({
        tag: element.tagName,
        className: typeof element.className === 'string' ? element.className : '',
        right: Math.round(element.getBoundingClientRect().right),
      }));
    return {
      clientWidth: root.clientWidth,
      scrollWidth: root.scrollWidth,
      offenders: offenders.slice(0, 8),
    };
  });

  expect(report.scrollWidth, `horizontal overflow: ${JSON.stringify(report)}`).toBe(
    report.clientWidth,
  );
  expect(report.offenders, `elements beyond viewport: ${JSON.stringify(report)}`).toHaveLength(0);
}

test('auth language menu stays visible and keyboard accessible on mobile', async ({ page }) => {
  await page.goto('/auth');
  await expect(page.locator('#login-identifier')).toBeVisible();

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 360, 390] as const) {
      await page.setViewportSize({ width, height: 840 });
      const trigger = page.locator('main header button[aria-haspopup="menu"]');
      await trigger.click();
      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();

      const bounds = await menu.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(16);
      expect(bounds!.y).toBeGreaterThanOrEqual(16);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width - 16);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(824);
      await expect(menu.getByRole('menuitemradio')).toHaveCount(2);
      expect(
        await page.evaluate(
          ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('[role="menu"]')),
          { x: bounds!.x + bounds!.width / 2, y: bounds!.y + bounds!.height / 2 },
        ),
      ).toBe(true);
      await expectNoHorizontalOverflow(page);

      await page.keyboard.press('ArrowDown');
      await expect(menu.locator('[role="menuitemradio"]:focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();

      await trigger.click();
      await expect(menu).toBeVisible();
      await page.getByRole('menuitemradio', { name: /english|inggris/i }).click();
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('ipungapps-language')))
        .toBe('en');

      await trigger.click();
      await expect(menu).toBeVisible();
      await page.locator('#login-identifier').click();
      await expect(menu).toBeHidden();

      await trigger.click();
      await expect(menu).toBeVisible();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('ipungapps-language')))
        .toBe('id');
    }
  }
});

test('auth forms and recovery dialog fit mobile and desktop viewports', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await expect(page.locator('#login-identifier')).toBeVisible();

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 840 });
      await expectNoHorizontalOverflow(page);
    }
  }

  await page.setViewportSize({ width: 320, height: 840 });
  await page.getByRole('button', { name: /lupa kata sandi|forgot password/i }).click();
  await expect(page.locator('#recovery-code')).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 840 });
    await expectNoHorizontalOverflow(page);
  }

  await page
    .getByRole('button', { name: /kembali ke masuk|back to sign in|masuk/i })
    .first()
    .click();
  await page
    .getByRole('button', { name: /daftar|register/i })
    .first()
    .click();
  const account = makeAccount();
  await page.fill('#register-name', account.name);
  await page.fill('#register-email', account.email);
  await page.fill('#register-username', account.username);
  await page.fill('#register-password', account.password);
  await page.fill('#register-confirm-password', account.password);
  await page.getByRole('checkbox').check();
  await page.locator('main form button[type="submit"]').click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/akun dibuat|account created/i)).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 840 });
    await expectNoHorizontalOverflow(page);
    const code = dialog.locator('code');
    const codeLayout = await code.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return {
        lineCount: range.getClientRects().length,
        right: element.getBoundingClientRect().right,
      };
    });
    expect(codeLayout.lineCount, `recovery code wraps at ${width}px`).toBe(1);
    expect(codeLayout.right, `recovery code exceeds ${width}px`).toBeLessThanOrEqual(width);
    expect(
      await dialog.getByRole('button', { name: /selesai|done/i }).evaluate((element) => {
        return element.getBoundingClientRect().width;
      }),
    ).toBeGreaterThan(0);
  }
});
