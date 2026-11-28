# iPungApps

A local-first personal-finance and small-business PWA. Every record lives in the browser's IndexedDB; nothing is uploaded to a server. The app ships in Indonesian by default, with a full English translation, and formats money in IDR by default with 16 selectable display currencies.

## Features

- **Accounts and wallets** — multiple wallets per currency, custom ordering, archive/restore, per-wallet balances.
- **Transactions** — income, expense, and transfers between wallets; categories, notes, tags, receipts, soft delete, search and filters. The Transactions page groups the list, recurring schedules, and categories into tabs.
- **Planning** — monthly or custom budgets and savings goals with progress, threshold alerts, and completion states, grouped into two tabs on one page.
- **Debts and receivables** — contacts, due dates, partial payments, overdue tracking, and profit on credit sales via an optional cost price (markup). Expected and realized profit are derived from payments.
- **Buy and sell** — inventory items, sales with paid/pending payments, adjustments, and profit reporting.
- **Credential vault** — account credentials encrypted at rest with AES-GCM behind a separate Vault PIN, masked values with reveal/copy, and clipboard clearing after 30 seconds.
- **Reports** — period, wallet, category, and type filters; profit summary, cash flow, category breakdown, debt, and business tabs; CSV, Excel, PDF, and print exports.
- **Data portability** — full JSON backup and restore, CSV transaction export, guided CSV import with column mapping and duplicate detection, and delete-all-data.
- **Settings** — language, base and display currency, exchange rates, light/dark/system theme, six accent colors, date/number formats, app lock PIN with idle timeout, notification preferences, and backup/restore under the Data tab.
- **PWA** — installable, offline-capable in production builds, with an in-app install prompt.

## Requirements

- Node.js `^20.19.0` or `>=22.12.0`
- npm 10+
- A current Chromium, Firefox, or Safari browser with IndexedDB and service-worker support
- Google Chrome for the Playwright end-to-end suite (the config uses `channel: 'chrome'`)

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite (by default `http://localhost:5173`). Vite binds to `localhost`/`[::1]`; if a tool needs IPv4, run `npm run dev -- --host 127.0.0.1`.

## Production build and preview

```bash
npm run build
npm run preview
```

`npm run build` type-checks the whole project before bundling. Preview runs at `http://localhost:4173`. The service worker is generated only for production builds, so test offline behavior and installation from `preview`, not `dev`.

## Usage guide

1. **Create an account.** On first visit, choose Register. The account is stored locally; the password is hashed with PBKDF2-SHA-256 (210,000 iterations, unique 16-byte salt) and never stored in plain text. Save the one-time recovery code shown after registration.
2. **Add a wallet.** Wallets → New wallet. Pick a currency, opening balance, color, and icon. Every transaction belongs to a wallet.
3. **Record money.** Use Quick add in the header or the Transactions page. Income and expense need a category; transfers move money between two wallets as linked source/destination legs.
4. **Plan ahead.** Planning combines budgets and savings goals in one page with two tabs.
5. **Track credit sales.** Debts & receivables support contacts, due dates, partial payments, and an optional cost price so profit is calculated from the markup.
6. **Run the business ledger.** Buy & sell records purchases, sales (paid or pending), adjustments, and per-item profit. Pending sales can create linked receivables.
7. **Store credentials safely.** Business → Vault: set a Vault PIN, then add encrypted account credentials. The vault locks itself and can be locked manually; secrets are revealed only on request and copied values are cleared from the clipboard after 30 seconds.
8. **Review and export.** Reports offers filters, comparisons, and CSV/Excel/PDF/print output. Settings → Data handles JSON backup/restore and CSV import/export.
9. **Personalize.** Settings → Language & currency changes the app language, currencies, and exchange rates; the General tab covers theme, accent, formats, app lock, and notifications. These preferences travel with the account.
10. **Back up regularly.** The JSON backup includes all tables and settings. Treat it as sensitive: it contains password hashes and encrypted vault data.

## Security and privacy

- Local-first: there is no backend and no telemetry. Clearing site data without a backup permanently removes the account.
- Passwords are hashed with PBKDF2 via the Web Crypto API; comparisons are constant-time. Credentials never appear in logs or URLs.
- Vault secrets are encrypted with AES-GCM. The key is derived from the Vault PIN with PBKDF2 (high iteration count, random salt) and a random IV per record; the vault is locked by default.
- The app lock PIN gates the UI after the configured idle timeout; logging out clears the session from both `localStorage` and `sessionStorage`.
- CSV export escapes formula-leading characters to mitigate spreadsheet formula injection.

## Accessibility and performance

- WCAG AA contrast tokens for light and dark themes, visible focus rings, skip-to-content, semantic landmarks, and labeled controls.
- Interactive targets are at least 44 px; layouts were verified from 360 px to 1920 px with no horizontal overflow.
- Reduced-motion preferences disable page, tab, and splash animations.
- Routes are lazy-loaded and heavyweight libraries (charts, PDF/Excel export) load on demand; the app shell is precached, while those export chunks are cached on first use so installation stays light.

## Quality commands

```bash
npm run typecheck     # strict TypeScript, no emit
npm run lint          # ESLint, zero warnings expected
npm run format:check  # Prettier check
npm test              # Vitest unit tests (calculations, services, i18n parity)
npm run test:e2e      # Playwright end-to-end suite
```

The unit suite covers finance, debt, and business calculations, money/currency helpers, CSV safety, backup validation, crypto, and i18n key parity. The Playwright suite starts its own dev server on `127.0.0.1:5181` and covers:

- `e2e/smoke.spec.ts` — register, income, transfer, backup/restore, invalid backup, language/theme switching, logout, login, and route guards.
- `e2e/responsive.spec.ts` — seven viewport widths (360–1920 px) across all routes, overflow checks, 44 px target checks, and screenshots in `e2e/artifacts/`.
- `e2e/navigation.spec.ts` — mobile header without truncation or preference selectors, immediate page rendering with scroll reset, grouped “More” drawer, notification sheet/popover viewport bounds, legacy URL redirects, and hard refresh on every route.
- `e2e/a11y.spec.ts` — in-browser WCAG contrast walker in light and dark themes plus reduced-motion verification.
- `e2e/integrity.spec.ts` — wallet balances match records after creating, editing, and deleting transactions.

## Routes

| Route             | Purpose                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/auth`           | Register / sign in                                                                                                      |
| `/`               | Dashboard with periods, balances, and insights                                                                          |
| `/transactions`   | Transactions: All, Recurring, and Categories tabs                                                                       |
| `/wallets`        | Wallet management                                                                                                       |
| `/planning`       | Planning: Budgets and Savings goals tabs                                                                                |
| `/debts`          | Debts, receivables, contacts, payments                                                                                  |
| `/business`       | Inventory, sales, adjustments, vault                                                                                    |
| `/reports`        | Reports with filters and exports                                                                                        |
| `/settings`       | General, Data, and Language & currency tabs                                                                             |
| `/settings/about` | App information                                                                                                         |
| `/design-system`  | Internal UI reference (development builds only)                                                                         |
| Legacy URLs       | `/categories`, `/recurring`, `/budgets`, `/savings`, `/data`, and `/settings/currencies` redirect to their merged pages |
| Any unknown route | Localized 404 page                                                                                                      |

## Project structure

```text
src/
├── app/                # entry, providers, router, route guards, error boundary
├── components/
│   ├── layout/         # app shell, overlays, install prompt
│   └── ui/             # design-system primitives
├── db/                 # Dexie schema (version 6)
├── features/           # auth, dashboard, transactions, wallets, categories,
│                       # recurring, budgets, savings, debts, business, reports,
│                       # data, settings, design-system, shared finance visuals
├── hooks/              # shared React hooks
├── i18n/               # i18next setup and en/id locales
├── lib/                # crypto, calculations, services, backup, CSV/PDF/Excel
├── store/              # Zustand auth and UI stores
├── styles/             # Tailwind entry and theme tokens
└── types/              # strict domain types
```

The Dexie database (`ipungapps`) is at schema version 6 with 19 object stores, including users, wallets, categories, transactions, receipts, budgets, recurring transactions, savings goals and contributions, debts, contacts and payments, business items/sales/adjustments, encrypted account credentials, exchange rates, settings, and vault metadata. Money is stored in integer minor units; timestamps are ISO 8601 strings.

## Stack

React 18, TypeScript 5.9 (strict), Vite 7, Tailwind CSS 3 (semantic tokens, class-based dark mode), Framer Motion 14, React Router 6, Zustand 5, Dexie 4, react-i18next, Recharts 3, React Hook Form, Zod 4, lucide-react, sonner, ExcelJS, jsPDF, and vite-plugin-pwa.

## Notes and limitations

- Data is scoped to a single browser profile. There is no account sync; use backup/restore to move between devices.
- The vault PIN cannot be recovered. If it is lost, encrypted vault entries cannot be decrypted; keep the PIN safe alongside your backups.
- React Router 6.30.x has two moderate advisories whose fixes require v7. This client-only app uses static internal targets and has no SSR path, so v6 is retained; run `npm audit` for current details.
- In proxy-managed Node environments, Node may print an `UNDICI-EHPA` experimental warning before commands. It comes from the runtime configuration, not from project code.
