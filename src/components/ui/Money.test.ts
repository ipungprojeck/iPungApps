import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import type { MoneyContextValue } from '@/hooks/useMoney';
import { MoneyContext } from '@/hooks/useMoney';
import type { CurrencyCode } from '@/types';
import { Money } from './Money';

const privacy = vi.hoisted(() => ({ hideBalance: false }));
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }));
vi.mock('@/store/balancePrivacyStore', () => ({
  useBalancePrivacyStore: (selector: (state: { hideBalance: boolean }) => unknown) =>
    selector(privacy),
}));

const moneyContext: MoneyContextValue = {
  locale: 'id',
  intlLocale: 'id-ID',
  baseCurrency: 'IDR',
  displayCurrency: 'IDR',
  rates: { IDR: 1 },
  rateRecords: [],
  ratesLoading: false,
  rateError: null,
  convert: (amountMinor) => amountMinor,
  money: (amountMinor, currency = 'IDR') => `${currency} ${amountMinor.toLocaleString('id-ID')}`,
  format: (amountMinor, currency: CurrencyCode = 'IDR') =>
    `${currency} ${amountMinor.toLocaleString('id-ID')}`,
  formatNumber: (number) => number.toLocaleString('id-ID'),
  formatRate: (number) => number.toString(),
  formatDate: (value) => String(value),
  formatRelativeTime: (value) => String(value),
  refreshRates: async () => {},
};

function renderMoney(...amounts: number[]) {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        MoneyContext.Provider,
        { value: moneyContext },
        createElement(
          Fragment,
          null,
          ...amounts.map((amountMinor, index) =>
            createElement(Money, { key: index, amountMinor, sensitive: true }),
          ),
        ),
      ),
    ),
  );
}

afterEach(() => {
  privacy.hideBalance = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('sensitive Money values', () => {
  it('masks every sensitive instance without exposing its value to assistive technology', () => {
    privacy.hideBalance = true;
    const consoleError = vi.spyOn(console, 'error');
    const markup = renderMoney(123_456, 987_654);

    expect(markup).not.toContain('123.456');
    expect(markup).not.toContain('987.654');
    expect(markup.match(/aria-label="(?:Saldo disembunyikan|Balance hidden)"/g)).toHaveLength(2);
    expect(markup.match(/•/g)?.length).toBeGreaterThanOrEqual(10);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('allows explicitly non-sensitive values to remain visible', () => {
    privacy.hideBalance = true;
    const markup = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          MoneyContext.Provider,
          { value: moneyContext },
          createElement(Money, { amountMinor: 123_456, sensitive: false }),
        ),
      ),
    );
    expect(markup).toContain('123.456');
  });
});
