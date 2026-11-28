import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import {
  addIncomeOrExpense,
  addTransfer,
  makeAccount,
  registerAccount,
  setLanguage,
} from './helpers';

const widths = [360, 390, 768, 1024, 1440, 1920] as const;
const routes = [
  '/',
  '/transactions',
  '/wallets',
  '/categories',
  '/recurring',
  '/budgets',
  '/savings',
  '/debts',
  '/business',
  '/reports',
  '/data',
  '/settings',
] as const;

interface LayoutReport {
  overflow: number;
  smallTargets: Array<{ label: string; width: number; height: number }>;
}

async function measure(page: import('@playwright/test').Page): Promise<LayoutReport> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const overflow = root.scrollWidth - window.innerWidth;
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        'header button, header select, main button, main select, main [role="button"], main [role="switch"], main [role="tab"]',
      ),
    ];
    const smallTargets = controls
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          rect.top < window.innerHeight * 2
        );
      })
      .map((element) => ({
        label: ((element.getAttribute('aria-label') || element.textContent || '') as string)
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40),
        width: Math.round(element.getBoundingClientRect().width),
        height: Math.round(element.getBoundingClientRect().height),
      }))
      .filter((target) => target.width < 44 || target.height < 44);
    return { overflow, smallTargets };
  });
}

test('all main pages stay within the viewport from 360px to 1920px', async ({ page }) => {
  test.setTimeout(240_000);
  const account = makeAccount();
  await registerAccount(page, account);
  await setLanguage(page, 'en');
  await addIncomeOrExpense(page, 'income', '250000', 'Layout income');
  await addTransfer(page, '100000', 'Layout transfer');

  mkdirSync('e2e/artifacts', { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));

  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 768 ? 780 : 900 });
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();
      await page.waitForTimeout(500);
      const report = await measure(page);
      expect(
        report.overflow,
        `horizontal overflow ${report.overflow}px at ${width}px on ${route}`,
      ).toBeLessThanOrEqual(1);
      if (report.smallTargets.length > 0) {
        console.log(
          `small targets ${width}px ${route}: ${JSON.stringify(report.smallTargets.slice(0, 8))}`,
        );
      }
      expect(
        report.smallTargets,
        `touch targets below 44px at ${width}px on ${route}: ${JSON.stringify(report.smallTargets.slice(0, 8))}`,
      ).toHaveLength(0);
    }

    if (width === 360 || width === 768) {
      await page.goto('/');
      await page.waitForTimeout(600);
      await page.screenshot({
        path: `e2e/artifacts/dashboard-${width}-light.png`,
        fullPage: true,
      });
    }
    if (width === 1440 || width === 1920) {
      await page.goto('/');
      await page.waitForTimeout(600);
      await page.screenshot({
        path: `e2e/artifacts/dashboard-${width}-light.png`,
        fullPage: false,
      });
    }
  }

  expect(errors, `page errors: ${errors.join(' | ')}`).toHaveLength(0);
});
