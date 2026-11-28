import { expect, test, type Page } from '@playwright/test';
import {
  addIncomeOrExpense,
  addTransfer,
  makeAccount,
  registerAccount,
  setLanguage,
} from './helpers';

const scanRoutes = [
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

interface ContrastFailure {
  label: string;
  className: string;
  ratio: number;
  fontSize: number;
  color: string;
  background: string;
}

async function scanContrast(page: Page): Promise<ContrastFailure[]> {
  return page.evaluate(() => {
    interface Rgba {
      r: number;
      g: number;
      b: number;
      a: number;
    }
    const parse = (value: string): Rgba | null => {
      const match = /rgba?\(([^)]+)\)/.exec(value);
      if (!match || !match[1]) return null;
      const parts = match[1].split(/[,/]/).map((part) => Number.parseFloat(part.trim()));
      if (parts.length < 3 || parts.some((part) => Number.isNaN(part))) return null;
      return { r: parts[0]!, g: parts[1]!, b: parts[2]!, a: parts[3] ?? 1 };
    };
    const channel = (value: number): number => {
      const normalized = value / 255;
      return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (color: Rgba): number =>
      0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
    const blend = (foreground: Rgba, background: Rgba): Rgba => {
      const alpha = foreground.a;
      return {
        r: foreground.r * alpha + background.r * (1 - alpha),
        g: foreground.g * alpha + background.g * (1 - alpha),
        b: foreground.b * alpha + background.b * (1 - alpha),
        a: 1,
      };
    };
    const contrast = (first: Rgba, second: Rgba): number => {
      const light = Math.max(luminance(first), luminance(second));
      const dark = Math.min(luminance(first), luminance(second));
      return (light + 0.05) / (dark + 0.05);
    };
    const effectiveBackground = (element: Element): Rgba | null => {
      const chain: Element[] = [];
      let node: Element | null = element;
      while (node) {
        chain.push(node);
        node = node.parentElement;
      }
      const bodyColor = parse(getComputedStyle(document.body).backgroundColor);
      let result: Rgba =
        bodyColor && bodyColor.a > 0 ? bodyColor : { r: 255, g: 255, b: 255, a: 1 };
      for (const current of chain.reverse()) {
        const style = getComputedStyle(current);
        if (style.backgroundImage !== 'none') return null;
        if (Number.parseFloat(style.opacity) < 1) return null;
        const background = parse(style.backgroundColor);
        if (background && background.a > 0) result = blend(background, result);
      }
      return result;
    };

    const failures: ContrastFailure[] = [];
    const seen = new Set<string>();
    const elements = [...document.querySelectorAll<HTMLElement>('main *, body > div *')];
    for (const element of elements) {
      if (element.closest('svg')) continue;
      const hasText = [...element.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 1,
      );
      if (!hasText) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const fontSize = Number.parseFloat(style.fontSize);
      if (fontSize < 11) continue;
      const foreground = parse(style.color);
      if (!foreground || foreground.a === 0) continue;
      const background = effectiveBackground(element);
      if (!background) continue;
      const text = blend(foreground, background);
      const ratio = contrast(text, background);
      const weight = Number.parseInt(style.fontWeight, 10) || 400;
      const large = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
      const threshold = large ? 3 : 4.5;
      if (ratio + 0.05 < threshold) {
        const key = `${element.className}|${Math.round(fontSize)}|${style.color}|${Math.round(ratio * 10)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        failures.push({
          label: (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50),
          className: (element.className || '').toString().slice(0, 90),
          ratio: Math.round(ratio * 100) / 100,
          fontSize,
          color: style.color,
          background: `rgb(${Math.round(background.r)}, ${Math.round(background.g)}, ${Math.round(background.b)})`,
        });
      }
    }
    return failures.slice(0, 25);
  });
}

test('all main pages meet WCAG AA text contrast in light and dark mode', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await registerAccount(page, makeAccount());
  await setLanguage(page, 'en');
  await addIncomeOrExpense(page, 'income', '250000', 'Contrast income');
  await addTransfer(page, '100000', 'Contrast transfer');

  const report: ContrastFailure[] = [];
  for (const theme of ['light', 'dark'] as const) {
    if (theme === 'dark') {
      await page.getByRole('banner').getByRole('button', { name: 'Dark mode' }).click();
    }
    for (const route of scanRoutes) {
      await page.goto(route);
      await expect(page.locator('#main-content')).toBeVisible();
      await page.waitForTimeout(500);
      const failures = await scanContrast(page);
      for (const failure of failures)
        report.push({ ...failure, label: `${theme} ${route} · ${failure.label}` });
    }
    if (theme === 'dark') {
      await page.getByRole('banner').getByRole('button', { name: 'Light mode' }).click();
    }
  }

  console.log(JSON.stringify(report, null, 1));
  expect(report, `contrast failures: ${JSON.stringify(report.slice(0, 5))}`).toHaveLength(0);
  expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
});

test('contrast scanner flags a known low-contrast sample', async ({ page }) => {
  await page.goto('/auth');
  await page.waitForSelector('#login-identifier');
  await page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    const sample = document.createElement('p');
    sample.style.cssText = 'color:#e5e7eb;background-color:#ffffff;font-size:16px;padding:8px';
    sample.textContent = 'Faint sanity sample';
    main.appendChild(sample);
  });
  const failures = await scanContrast(page);
  expect(failures.some((failure) => failure.label.includes('Faint sanity sample'))).toBe(true);
});

test('reduced motion skips the long splash and disables CSS motion', async ({ browser }) => {
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  const started = Date.now();
  await page.goto('/');
  await page.waitForSelector('#login-identifier', { timeout: 10_000 });
  const elapsed = Date.now() - started;
  expect(elapsed, `auth screen took ${elapsed}ms with reduced motion`).toBeLessThan(2400);

  const reduced = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.className = 'transition-all duration-500 animate-pulse';
    document.body.appendChild(probe);
    const style = getComputedStyle(probe);
    const duration = Number.parseFloat(style.transitionDuration) || 0;
    const animation = Number.parseFloat(style.animationDuration) || 0;
    probe.remove();
    return { duration, animation };
  });
  expect(reduced.duration).toBeLessThan(0.01);
  expect(reduced.animation).toBeLessThan(0.01);
  await context.close();
});
