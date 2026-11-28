import { MotionConfig, motion, useReducedMotion } from 'framer-motion';
import {
  Accessibility,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Keyboard,
  Layers3,
  Mail,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
  SunMoon,
  Trash2,
  WalletCards,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { Dialog } from '@/components/ui/Dialog';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Money } from '@/components/ui/Money';
import { Pagination } from '@/components/ui/Pagination';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { Skeleton, SkeletonCard, SkeletonText } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { ResponsiveTable, type TableColumn } from '@/components/ui/Table';
import { Tabs, type TabItem } from '@/components/ui/Tabs';
import { Textarea } from '@/components/ui/Textarea';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Tooltip } from '@/components/ui/Tooltip';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMoney } from '@/hooks/useMoney';
import { cn } from '@/lib/utils';

const navigationItems = [
  { href: '#foundations', labelKey: 'designSystem.navigation.foundations' },
  { href: '#actions', labelKey: 'designSystem.navigation.actions' },
  { href: '#forms', labelKey: 'designSystem.navigation.forms' },
  { href: '#feedback', labelKey: 'designSystem.navigation.feedback' },
  { href: '#data-display', labelKey: 'designSystem.navigation.dataDisplay' },
  { href: '#motion', labelKey: 'designSystem.navigation.motion' },
];

const colorSwatches = [
  {
    nameKey: 'designSystem.foundations.colors.indigo',
    token: 'brand-500',
    className: 'bg-brand-500',
  },
  {
    nameKey: 'designSystem.foundations.colors.violet',
    token: 'accent-500',
    className: 'bg-accent-500',
  },
  {
    nameKey: 'designSystem.foundations.colors.emerald',
    token: 'income-500',
    className: 'bg-income-500',
  },
  {
    nameKey: 'designSystem.foundations.colors.rose',
    token: 'expense-500',
    className: 'bg-expense-500',
  },
  {
    nameKey: 'designSystem.foundations.colors.amber',
    token: 'warning-500',
    className: 'bg-warning-500',
  },
  { nameKey: 'designSystem.foundations.colors.sky', token: 'info-500', className: 'bg-info-500' },
];

const semanticSurfaces = [
  {
    labelKey: 'designSystem.foundations.surfaces.surface',
    token: 'bg-surface · text-content',
    className: 'bg-surface text-content',
  },
  {
    labelKey: 'designSystem.foundations.surfaces.raised',
    token: 'bg-surface-raised',
    className: 'bg-surface-raised text-content',
  },
  {
    labelKey: 'designSystem.foundations.surfaces.muted',
    token: 'bg-surface-muted',
    className: 'bg-surface-muted text-content-muted',
  },
  {
    labelKey: 'designSystem.foundations.surfaces.inverse',
    token: 'bg-surface-inverse',
    className: 'bg-surface-inverse text-content-inverse',
  },
];

const radiusSpecimens = [
  { id: 'control', token: 'rounded-control', className: 'rounded-control' },
  { id: 'card', token: 'rounded-card', className: 'rounded-card' },
  { id: 'panel', token: 'rounded-3xl', className: 'rounded-3xl' },
  { id: 'pill', token: 'rounded-pill', className: 'rounded-pill' },
];

const shadowSpecimens = [
  { id: 'soft', token: 'shadow-soft', className: 'shadow-soft' },
  { id: 'card', token: 'shadow-card', className: 'shadow-card' },
  { id: 'elevated', token: 'shadow-elevated', className: 'shadow-elevated' },
  { id: 'glow', token: 'shadow-glow', className: 'shadow-glow' },
];

const accountOptions = [
  { value: 'personal', labelKey: 'designSystem.fixtures.accounts.personal' },
  { value: 'business', labelKey: 'designSystem.fixtures.accounts.business' },
  { value: 'savings', labelKey: 'designSystem.fixtures.accounts.savings' },
];

const sheetCurrencies = ['USD', 'IDR'] as const;
const activityFixtureDate = '2026-11-26T10:24:00';

type TransactionType = 'income' | 'expense';

interface Transaction {
  id: string;
  isoDate: string;
  descriptionKey: string;
  categoryKey: string;
  type: TransactionType;
  amountMinor: number;
}

const transactions: Transaction[] = [
  {
    id: 'tx-1001',
    isoDate: '2026-11-26',
    descriptionKey: 'designSystem.fixtures.transactions.studioRetainer',
    categoryKey: 'designSystem.fixtures.categories.freelance',
    type: 'income',
    amountMinor: 240000,
  },
  {
    id: 'tx-1002',
    isoDate: '2026-11-25',
    descriptionKey: 'designSystem.fixtures.transactions.cloudHosting',
    categoryKey: 'designSystem.fixtures.categories.software',
    type: 'expense',
    amountMinor: 4800,
  },
  {
    id: 'tx-1003',
    isoDate: '2026-11-24',
    descriptionKey: 'designSystem.fixtures.transactions.clientWorkshop',
    categoryKey: 'designSystem.fixtures.categories.consulting',
    type: 'income',
    amountMinor: 85000,
  },
  {
    id: 'tx-1004',
    isoDate: '2026-11-23',
    descriptionKey: 'designSystem.fixtures.transactions.groceries',
    categoryKey: 'designSystem.fixtures.categories.household',
    type: 'expense',
    amountMinor: 12640,
  },
  {
    id: 'tx-1005',
    isoDate: '2026-11-22',
    descriptionKey: 'designSystem.fixtures.transactions.designToolkit',
    categoryKey: 'designSystem.fixtures.categories.software',
    type: 'expense',
    amountMinor: 8900,
  },
  {
    id: 'tx-1006',
    isoDate: '2026-11-21',
    descriptionKey: 'designSystem.fixtures.transactions.partnerPayout',
    categoryKey: 'designSystem.fixtures.categories.dividends',
    type: 'income',
    amountMinor: 64000,
  },
  {
    id: 'tx-1007',
    isoDate: '2026-11-20',
    descriptionKey: 'designSystem.fixtures.transactions.teamLunch',
    categoryKey: 'designSystem.fixtures.categories.meals',
    type: 'expense',
    amountMinor: 7250,
  },
  {
    id: 'tx-1008',
    isoDate: '2026-11-19',
    descriptionKey: 'designSystem.fixtures.transactions.templateSales',
    categoryKey: 'designSystem.fixtures.categories.sales',
    type: 'income',
    amountMinor: 31875,
  },
];

const badgeVariants = [
  { variant: 'neutral', labelKey: 'designSystem.variants.neutral' },
  { variant: 'primary', labelKey: 'designSystem.variants.primary' },
  { variant: 'success', labelKey: 'designSystem.variants.success' },
  { variant: 'danger', labelKey: 'designSystem.variants.danger' },
  { variant: 'warning', labelKey: 'designSystem.variants.warning' },
  { variant: 'info', labelKey: 'designSystem.variants.info' },
  { variant: 'violet', labelKey: 'designSystem.variants.violet' },
] as const;

type TabValue = 'overview' | 'activity' | 'rules';
type SearchFeedbackKind = 'idle' | 'cleared' | 'results' | 'required';

interface SearchFeedback {
  kind: SearchFeedbackKind;
  query: string;
}

const cardVariants: Array<{
  variant: 'default' | 'glass' | 'muted';
  titleKey: string;
  descriptionKey: string;
  variantLabelKey: string;
}> = [
  {
    variant: 'default',
    titleKey: 'designSystem.cards.defaultTitle',
    descriptionKey: 'designSystem.cards.defaultDescription',
    variantLabelKey: 'designSystem.variants.default',
  },
  {
    variant: 'glass',
    titleKey: 'designSystem.cards.glassTitle',
    descriptionKey: 'designSystem.cards.glassDescription',
    variantLabelKey: 'designSystem.variants.glass',
  },
  {
    variant: 'muted',
    titleKey: 'designSystem.cards.mutedTitle',
    descriptionKey: 'designSystem.cards.mutedDescription',
    variantLabelKey: 'designSystem.variants.muted',
  },
];

function SectionHeading({
  id,
  index,
  eyebrow,
  title,
  description,
}: {
  id: string;
  index: string;
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="max-w-2xl">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-700 dark:text-brand-300">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-lg bg-brand-50 px-1.5 font-mono text-[10px] dark:bg-brand-500/15">
          {index}
        </span>
        {eyebrow}
      </p>
      <h2 id={id} className="mt-3 text-title font-bold text-content">
        {title}
      </h2>
      <p className="mt-3 text-sm leading-6 text-content-muted sm:text-base sm:leading-7">
        {description}
      </p>
    </div>
  );
}

function DemoSection({
  id,
  index,
  eyebrow,
  title,
  description,
  children,
}: {
  id: string;
  index: string;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="min-w-0 scroll-mt-28 lg:scroll-mt-32"
    >
      <SectionHeading
        id={`${id}-title`}
        index={index}
        eyebrow={eyebrow}
        title={title}
        description={description}
      />
      <div className="mt-6 min-w-0">{children}</div>
    </section>
  );
}

export default function DesignSystemPage() {
  const { t } = useTranslation();
  const { intlLocale, formatDate, formatNumber } = useMoney();
  useDocumentTitle(t('navigation.designSystem'));

  const prefersReducedMotion = useReducedMotion();
  const [note, setNote] = useState<string | null>(null);
  const noteValue = note ?? t('designSystem.forms.noteFixture');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFeedback, setSearchFeedback] = useState<SearchFeedback>({
    kind: 'idle',
    query: '',
  });
  const searchHint =
    searchFeedback.kind === 'results'
      ? t('designSystem.forms.searchResults', { query: searchFeedback.query })
      : searchFeedback.kind === 'cleared'
        ? t('designSystem.forms.searchCleared')
        : searchFeedback.kind === 'required'
          ? t('designSystem.forms.searchRequired')
          : t('designSystem.forms.searchIdle');
  const [usdAmount, setUsdAmount] = useState<number | undefined>(1250.5);
  const [idrAmount, setIdrAmount] = useState<number | undefined>(18500000);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [biometricEnabled, setBiometricEnabled] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<'idle' | 'archived'>('idle');
  const [walletCreated, setWalletCreated] = useState(false);
  const [sheetWalletName, setSheetWalletName] = useState<string | null>(null);
  const sheetWalletNameValue = sheetWalletName ?? t('designSystem.fixtures.wallets.emergencyFund');

  const [activeTab, setActiveTab] = useState<TabValue>('overview');
  const [page, setPage] = useState(1);
  const [motionPreviewLoaded, setMotionPreviewLoaded] = useState(false);

  const pageSize = 4;
  const pageCount = Math.ceil(transactions.length / pageSize);
  const visibleTransactions = transactions.slice((page - 1) * pageSize, page * pageSize);
  const accountSelectOptions = accountOptions.map((option) => ({
    value: option.value,
    label: t(option.labelKey),
  }));
  const currencyNames = new Intl.DisplayNames([intlLocale], { type: 'currency' });
  const sheetCurrencyOptions = sheetCurrencies.map((currency) => ({
    value: currency,
    label: t('designSystem.forms.currencyOption', {
      currency,
      name: currencyNames.of(currency) ?? currency,
    }),
  }));
  const transactionColumns: TableColumn<Transaction>[] = [
    {
      key: 'date',
      header: t('designSystem.transactions.date'),
      cell: (row) => (
        <time dateTime={row.isoDate} className="whitespace-nowrap tabular-nums">
          {formatDate(row.isoDate, { dateStyle: 'medium' })}
        </time>
      ),
    },
    {
      key: 'description',
      header: t('designSystem.transactions.description'),
      cell: (row) => <span className="font-medium">{t(row.descriptionKey)}</span>,
    },
    {
      key: 'category',
      header: t('designSystem.transactions.category'),
      cell: (row) => <span className="text-content-muted">{t(row.categoryKey)}</span>,
    },
    {
      key: 'type',
      header: t('designSystem.transactions.type'),
      cell: (row) => (
        <Badge variant={row.type === 'income' ? 'success' : 'danger'} dot>
          {t(
            row.type === 'income'
              ? 'designSystem.transactions.income'
              : 'designSystem.transactions.expense',
          )}
        </Badge>
      ),
    },
    {
      key: 'amount',
      header: t('designSystem.transactions.amount'),
      align: 'right',
      cell: (row) => (
        <Money
          amountMinor={row.type === 'income' ? row.amountMinor : -row.amountMinor}
          currency="USD"
          convert={false}
          showPositiveSign={row.type === 'income'}
          className={cn(
            'whitespace-nowrap font-semibold tabular-nums',
            row.type === 'income'
              ? 'text-income-700 dark:text-income-300'
              : 'text-expense-700 dark:text-expense-300',
          )}
        />
      ),
    },
  ];

  const tabItems: TabItem<TabValue>[] = [
    {
      value: 'overview',
      label: t('designSystem.tabs.overview'),
      icon: BarChart3,
      content: (
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            { labelKey: 'designSystem.tabs.totalBalance', amountMinor: 1248000 },
            { labelKey: 'designSystem.tabs.monthlyIncome', amountMinor: 420875 },
            { labelKey: 'designSystem.tabs.monthlyExpenses', amountMinor: 33590 },
          ].map((item) => (
            <div
              key={item.labelKey}
              className="min-w-0 rounded-2xl border border-line bg-surface p-4"
            >
              <dt className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                {t(item.labelKey)}
              </dt>
              <dd className="mt-2 break-words text-xl font-bold tabular-nums text-content">
                <Money amountMinor={item.amountMinor} currency="USD" convert={false} />
              </dd>
            </div>
          ))}
        </dl>
      ),
    },
    {
      value: 'activity',
      label: t('designSystem.tabs.activity'),
      icon: ArrowLeftRight,
      content: (
        <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-income-50 text-income-700 dark:bg-income-500/15 dark:text-income-300">
              <WalletCards className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-content">
                {t('designSystem.fixtures.transactions.studioRetainerReceived')}
              </p>
              <p className="mt-1 text-sm leading-6 text-content-muted">
                {t('designSystem.tabs.activityMeta', {
                  date: formatDate(activityFixtureDate, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                  account: t('designSystem.fixtures.accounts.personal'),
                })}
              </p>
            </div>
            <Money
              amountMinor={240000}
              currency="USD"
              convert={false}
              showPositiveSign
              className="ml-auto shrink-0 font-semibold tabular-nums text-income-700 dark:text-income-300"
            />
          </div>
        </div>
      ),
    },
    {
      value: 'rules',
      label: t('designSystem.tabs.rules'),
      icon: ShieldCheck,
      content: (
        <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-300">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-content">{t('designSystem.tabs.weeklyMoneyCheck')}</p>
            <p className="mt-1 text-sm leading-6 text-content-muted">
              {t('designSystem.tabs.weeklyMoneyCheckDescription')}
            </p>
          </div>
        </div>
      ),
    },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto w-full min-w-0 max-w-7xl overflow-x-clip px-4 py-6 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
        <header className="relative isolate overflow-hidden rounded-3xl bg-primary-gradient text-white shadow-elevated">
          <div
            className="pointer-events-none absolute inset-0 bg-mesh opacity-80"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent-400/30 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-sky-400/15 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative grid gap-10 p-5 sm:p-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(16rem,0.8fr)] lg:items-center lg:p-12">
            <div className="min-w-0">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-white/80">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {t('designSystem.hero.eyebrow', { appName: t('common.appName') })}
                </p>
                <div className="w-fit rounded-2xl border border-white/20 bg-white/10 p-1 backdrop-blur-xl">
                  <ThemeToggle compact />
                </div>
              </div>

              <h1 className="mt-7 max-w-2xl text-display font-bold text-white">
                {t('navigation.designSystem')}
              </h1>
              <p className="mt-5 max-w-2xl text-pretty text-base leading-7 text-indigo-100 sm:text-lg sm:leading-8">
                {t('designSystem.hero.description')}
              </p>

              <ul
                className="mt-7 flex flex-wrap gap-2"
                aria-label={t('designSystem.hero.qualitiesLabel')}
              >
                {[
                  { icon: SunMoon, labelKey: 'designSystem.hero.lightAndDark' },
                  { icon: Keyboard, labelKey: 'designSystem.hero.keyboardReady' },
                  { icon: Accessibility, labelKey: 'designSystem.hero.reducedMotionAware' },
                ].map(({ icon: Icon, labelKey }) => (
                  <li
                    key={labelKey}
                    className="inline-flex items-center gap-2 rounded-pill border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md"
                  >
                    <Icon className="h-3.5 w-3.5 text-indigo-100" aria-hidden="true" />
                    {t(labelKey)}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative hidden lg:block" aria-hidden="true">
              <div className="absolute -inset-6 rounded-[2.5rem] border border-white/10 bg-white/5 backdrop-blur-sm" />
              <div className="relative rounded-3xl border border-white/20 bg-white/10 p-5 shadow-2xl backdrop-blur-xl">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20">
                    <Layers3 className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">
                      {t('designSystem.hero.componentLibrary')}
                    </p>
                    <p className="mt-0.5 text-xs text-indigo-100">
                      {t('designSystem.hero.componentMeta', { version: 'v1' })}
                    </p>
                  </div>
                  <span className="ml-auto h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_0_4px_rgba(110,231,183,0.15)]" />
                </div>

                <div className="mt-5 rounded-2xl bg-slate-950/20 p-4 ring-1 ring-white/10">
                  <div className="flex items-center justify-between gap-3 text-xs text-indigo-100">
                    <span>{t('designSystem.hero.monthlyBalance')}</span>
                    <span className="rounded-pill bg-emerald-300/15 px-2 py-1 font-semibold text-emerald-200">
                      {t('designSystem.hero.balanceChange', { value: formatNumber(8.4, 1) })}
                    </span>
                  </div>
                  <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
                    <Money amountMinor={1248000} currency="USD" convert={false} />
                  </p>
                  <div className="mt-5 flex h-16 items-end gap-2">
                    {['h-7', 'h-10', 'h-8', 'h-14', 'h-11', 'h-16', 'h-12'].map((height, index) => (
                      <span
                        key={`${height}-${index}`}
                        className={cn(
                          'flex-1 rounded-t-md bg-gradient-to-t from-indigo-300/50 to-violet-200/90',
                          height,
                        )}
                      />
                    ))}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[10px] font-semibold text-indigo-50">
                  {[
                    'designSystem.hero.accessible',
                    'designSystem.hero.responsive',
                    'designSystem.hero.tokenized',
                  ].map((labelKey) => (
                    <span
                      key={labelKey}
                      className="rounded-xl bg-white/10 px-2 py-2 ring-1 ring-white/10"
                    >
                      {t(labelKey)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </header>

        <nav
          aria-label={t('designSystem.navigation.sectionsLabel')}
          className="sticky top-16 z-20 mt-6 min-w-0 rounded-2xl border border-line bg-canvas/90 p-2 shadow-soft backdrop-blur-xl lg:top-20"
        >
          <div className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {navigationItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="inline-flex min-h-10 shrink-0 items-center rounded-xl px-3.5 text-sm font-semibold text-content-muted transition-colors duration-200 hover:bg-surface hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
              >
                {t(item.labelKey)}
              </a>
            ))}
          </div>
        </nav>

        <div className="mt-12 space-y-16 sm:mt-14 sm:space-y-20">
          <DemoSection
            id="foundations"
            index="01"
            eyebrow={t('designSystem.sections.foundations.eyebrow')}
            title={t('designSystem.sections.foundations.title')}
            description={t('designSystem.sections.foundations.description')}
          >
            <div className="grid min-w-0 gap-5">
              <Card>
                <CardHeader>
                  <CardTitle>{t('designSystem.foundations.colorPaletteTitle')}</CardTitle>
                  <CardDescription>
                    {t('designSystem.foundations.colorPaletteDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {colorSwatches.map((swatch) => (
                      <div
                        key={swatch.nameKey}
                        className="min-w-0 rounded-2xl border border-line bg-surface p-3"
                      >
                        <div
                          className={cn(
                            'h-16 w-full rounded-xl ring-1 ring-inset ring-white/20',
                            swatch.className,
                          )}
                          aria-hidden="true"
                        />
                        <div className="mt-3 flex flex-col gap-1">
                          <span className="text-sm font-semibold text-content">
                            {t(swatch.nameKey)}
                          </span>
                          <code className="break-all text-[10px] text-content-muted">
                            bg-{swatch.token}
                          </code>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <div className="grid min-w-0 gap-5 lg:grid-cols-3">
                <Card>
                  <CardHeader>
                    <CardTitle>{t('designSystem.foundations.semanticLayersTitle')}</CardTitle>
                    <CardDescription>
                      {t('designSystem.foundations.semanticLayersDescription')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {semanticSurfaces.map((surface) => (
                      <div
                        key={surface.labelKey}
                        className={cn(
                          'min-w-0 rounded-xl border border-line p-3 shadow-sm',
                          surface.className,
                        )}
                      >
                        <p className="text-sm font-semibold">{t(surface.labelKey)}</p>
                        <code className="mt-1 block break-all text-[10px] opacity-75">
                          {surface.token}
                        </code>
                      </div>
                    ))}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {[
                        { id: 'line', className: 'border-line' },
                        { id: 'strong', className: 'border-line-strong' },
                        { id: 'subtle', className: 'border-line-subtle' },
                      ].map((line) => (
                        <div key={line.id} className="min-w-0">
                          <div
                            className={cn('h-8 rounded-lg border-2 bg-surface', line.className)}
                          />
                          <p className="mt-1.5 break-all text-[10px] text-content-muted">
                            {line.className}
                          </p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t('designSystem.foundations.shapeElevationTitle')}</CardTitle>
                    <CardDescription>
                      {t('designSystem.foundations.shapeElevationDescription')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div>
                      <p className="mb-3 text-xs font-bold uppercase tracking-wider text-content-muted">
                        {t('designSystem.foundations.radius')}
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        {radiusSpecimens.map((radius) => (
                          <div key={radius.id} className="min-w-0">
                            <div
                              className={cn(
                                'h-11 w-full border border-line bg-primary-soft',
                                radius.className,
                              )}
                            />
                            <code className="mt-2 block break-all text-[10px] text-content-muted">
                              {radius.token}
                            </code>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="mb-3 text-xs font-bold uppercase tracking-wider text-content-muted">
                        {t('designSystem.foundations.shadow')}
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        {shadowSpecimens.map((shadow) => (
                          <div
                            key={shadow.id}
                            className={cn(
                              'flex min-h-14 min-w-0 items-center justify-center rounded-xl border border-line bg-surface p-2',
                              shadow.className,
                            )}
                          >
                            <code className="break-all text-[10px] text-content-muted">
                              {shadow.token}
                            </code>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t('designSystem.foundations.typographyTitle')}</CardTitle>
                    <CardDescription>
                      {t('designSystem.foundations.typographyDescription')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="min-w-0 border-b border-line-subtle pb-5">
                      <code className="text-[10px] text-content-muted">text-display</code>
                      <p className="mt-2 break-words text-display font-bold leading-none tracking-tight text-content">
                        {t('designSystem.foundations.typeSamples.display')}
                      </p>
                    </div>
                    <div className="border-b border-line-subtle pb-5">
                      <code className="text-[10px] text-content-muted">text-title</code>
                      <p className="mt-2 text-title font-bold text-content">
                        {t('designSystem.foundations.typeSamples.title')}
                      </p>
                    </div>
                    <div className="border-b border-line-subtle pb-5">
                      <code className="text-[10px] text-content-muted">text-subtitle</code>
                      <p className="mt-2 text-subtitle font-semibold text-content">
                        {t('designSystem.foundations.typeSamples.subtitle')}
                      </p>
                    </div>
                    <div>
                      <code className="text-[10px] text-content-muted">text-sm · leading-6</code>
                      <p className="mt-2 text-sm leading-6 text-content-muted">
                        {t('designSystem.foundations.typeSamples.body')}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </DemoSection>

          <DemoSection
            id="actions"
            index="02"
            eyebrow={t('designSystem.sections.actions.eyebrow')}
            title={t('designSystem.sections.actions.title')}
            description={t('designSystem.sections.actions.description')}
          >
            <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
              <Card>
                <CardHeader>
                  <CardTitle>{t('designSystem.actions.buttonsTitle')}</CardTitle>
                  <CardDescription>{t('designSystem.actions.buttonsDescription')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-7">
                  <div>
                    <p className="mb-3 text-xs font-bold uppercase tracking-wider text-content-muted">
                      {t('designSystem.actions.variants')}
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Button leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}>
                        {t('designSystem.actions.addTransaction')}
                      </Button>
                      <Button variant="secondary">{t('designSystem.actions.saveDraft')}</Button>
                      <Button variant="ghost">{t('common.cancel')}</Button>
                      <Button
                        variant="danger"
                        leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                      >
                        {t('designSystem.actions.delete')}
                      </Button>
                      <Button
                        variant="success"
                        leftIcon={<Check className="h-4 w-4" aria-hidden="true" />}
                      >
                        {t('designSystem.actions.approve')}
                      </Button>
                    </div>
                  </div>

                  <div>
                    <p className="mb-3 text-xs font-bold uppercase tracking-wider text-content-muted">
                      {t('designSystem.actions.sizes')}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button size="sm">{t('designSystem.actions.small')}</Button>
                      <Button size="md">{t('designSystem.actions.medium')}</Button>
                      <Button
                        size="lg"
                        rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                      >
                        {t('designSystem.actions.large')}
                      </Button>
                    </div>
                  </div>

                  <div>
                    <p className="mb-3 text-xs font-bold uppercase tracking-wider text-content-muted">
                      {t('designSystem.actions.asyncDisabled')}
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Button loading>{t('designSystem.actions.savingChanges')}</Button>
                      <Button variant="secondary" disabled>
                        {t('designSystem.actions.unavailable')}
                      </Button>
                    </div>
                  </div>

                  <Button
                    variant="secondary"
                    fullWidth
                    leftIcon={<WalletCards className="h-4 w-4" aria-hidden="true" />}
                  >
                    {t('designSystem.actions.fullWidth')}
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t('designSystem.actions.iconActionsTitle')}</CardTitle>
                  <CardDescription>
                    {t('designSystem.actions.iconActionsDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div>
                    <p className="mb-3 text-xs font-bold uppercase tracking-wider text-content-muted">
                      {t('designSystem.actions.iconButtons')}
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Tooltip content={t('designSystem.actions.createWallet')}>
                        <Button size="icon" aria-label={t('designSystem.actions.createWallet')}>
                          <Plus className="h-5 w-5" aria-hidden="true" />
                        </Button>
                      </Tooltip>
                      <Tooltip
                        content={t('designSystem.actions.openDisplaySettings')}
                        side="bottom"
                      >
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label={t('designSystem.actions.openDisplaySettings')}
                        >
                          <Settings2 className="h-5 w-5" aria-hidden="true" />
                        </Button>
                      </Tooltip>
                      <Tooltip content={t('designSystem.actions.deleteItem')} side="top">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('designSystem.actions.deleteItem')}
                        >
                          <Trash2 className="h-5 w-5" aria-hidden="true" />
                        </Button>
                      </Tooltip>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-line bg-surface-muted/60 p-4">
                    <div className="flex items-start gap-3">
                      <Keyboard
                        className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-300"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-sm font-semibold text-content">
                          {t('designSystem.actions.keyboardFocusTitle')}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-content-muted">
                          {t('designSystem.actions.keyboardFocusDescription')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    onClick={() =>
                      document.getElementById('forms')?.scrollIntoView({
                        behavior: prefersReducedMotion ? 'auto' : 'smooth',
                      })
                    }
                  >
                    {t('designSystem.actions.exploreForms')}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </DemoSection>

          <DemoSection
            id="forms"
            index="03"
            eyebrow={t('designSystem.sections.forms.eyebrow')}
            title={t('designSystem.sections.forms.title')}
            description={t('designSystem.sections.forms.description')}
          >
            <Card>
              <CardHeader>
                <CardTitle>{t('designSystem.forms.inputGalleryTitle')}</CardTitle>
                <CardDescription>{t('designSystem.forms.inputGalleryDescription')}</CardDescription>
              </CardHeader>
              <CardContent className="grid min-w-0 gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
                <Input
                  id="demo-full-name"
                  label={t('auth.name')}
                  defaultValue="Alya Putri"
                  hint={t('designSystem.forms.fullNameHint')}
                  autoComplete="name"
                />
                <Input
                  id="demo-account-id"
                  label={t('designSystem.forms.accountId')}
                  defaultValue="IPG-009184"
                  hint={t('designSystem.forms.accountIdHint')}
                  disabled
                />
                <Input
                  id="demo-email"
                  label={t('auth.email')}
                  type="email"
                  defaultValue="alya@"
                  error={t('auth.emailInvalid')}
                  hint={t('designSystem.forms.emailHint')}
                  startAdornment={<Mail className="h-4 w-4" aria-hidden="true" />}
                  autoComplete="email"
                />
                <PasswordInput
                  id="demo-password"
                  label={t('auth.newPassword')}
                  defaultValue="ipungapps-demo"
                  hint={t('designSystem.forms.passwordHint')}
                  showPasswordLabel={t('common.showPassword')}
                  hidePasswordLabel={t('common.hidePassword')}
                  autoComplete="new-password"
                />
                <Select
                  id="demo-account"
                  label={t('designSystem.forms.account')}
                  defaultValue="personal"
                  options={accountSelectOptions}
                  hint={t('designSystem.forms.accountHint')}
                />
                <Textarea
                  id="demo-notes"
                  label={t('designSystem.forms.transactionNote')}
                  value={noteValue}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={160}
                  rows={3}
                  hint={t('designSystem.forms.characterCount', {
                    current: formatNumber(noteValue.length),
                    max: formatNumber(160),
                  })}
                />
                <DatePicker
                  id="demo-date"
                  label={t('designSystem.forms.transactionDate')}
                  defaultValue="2026-11-26"
                  min="2026-01-01"
                  max="2026-12-31"
                  hint={t('designSystem.forms.dateHint')}
                />
                <SearchInput
                  id="demo-search"
                  label={t('designSystem.forms.searchTransactions')}
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    if (!event.target.value) {
                      setSearchFeedback({ kind: 'cleared', query: '' });
                    }
                  }}
                  onSearch={(value) =>
                    setSearchFeedback({
                      kind: value ? 'results' : 'required',
                      query: value,
                    })
                  }
                  searchLabel={t('common.search')}
                  clearLabel={t('common.clearSearch')}
                  hint={searchHint}
                  placeholder={t('designSystem.forms.searchPlaceholder')}
                />
                <div className="min-w-0">
                  <CurrencyInput
                    id="demo-usd"
                    label={t('designSystem.forms.amountInCurrency', { currency: 'USD' })}
                    value={usdAmount ?? null}
                    onValueChange={setUsdAmount}
                    currency="USD"
                    locale={intlLocale}
                    startAdornment={<CircleDollarSign className="h-4 w-4" aria-hidden="true" />}
                    aria-describedby="demo-usd-hint"
                  />
                  <p id="demo-usd-hint" className="mt-2 text-xs leading-relaxed text-content-muted">
                    {usdAmount === undefined ? (
                      t('designSystem.forms.liveValueEmpty')
                    ) : (
                      <Trans
                        i18nKey="designSystem.forms.liveValue"
                        values={{ value: formatNumber(usdAmount, 2) }}
                        components={{
                          money: (
                            <Money
                              amountMinor={Math.round(usdAmount * 100)}
                              currency="USD"
                              convert={false}
                            />
                          ),
                        }}
                      />
                    )}
                  </p>
                </div>
                <div className="min-w-0">
                  <CurrencyInput
                    id="demo-idr"
                    label={t('designSystem.forms.amountInCurrency', { currency: 'IDR' })}
                    value={idrAmount ?? null}
                    onValueChange={setIdrAmount}
                    currency="IDR"
                    locale={intlLocale}
                    startAdornment={<WalletCards className="h-4 w-4" aria-hidden="true" />}
                    aria-describedby="demo-idr-hint"
                  />
                  <p id="demo-idr-hint" className="mt-2 text-xs leading-relaxed text-content-muted">
                    {idrAmount === undefined ? (
                      t('designSystem.forms.liveValueEmpty')
                    ) : (
                      <Trans
                        i18nKey="designSystem.forms.liveValue"
                        values={{ value: formatNumber(idrAmount) }}
                        components={{
                          money: (
                            <Money
                              amountMinor={Math.round(idrAmount)}
                              currency="IDR"
                              convert={false}
                            />
                          ),
                        }}
                      />
                    )}
                  </p>
                </div>

                <div className="min-w-0 rounded-2xl border border-line bg-surface-muted/50 p-4">
                  <Switch
                    id="demo-notifications"
                    checked={notificationsEnabled}
                    onCheckedChange={setNotificationsEnabled}
                    label={t('designSystem.forms.transactionAlerts')}
                    description={t('designSystem.forms.transactionAlertsDescription')}
                  />
                </div>
                <div className="min-w-0 rounded-2xl border border-line bg-surface-muted/50 p-4">
                  <Switch
                    id="demo-biometric"
                    checked={biometricEnabled}
                    onCheckedChange={setBiometricEnabled}
                    label={t('designSystem.forms.biometricUnlock')}
                    description={t('designSystem.forms.biometricUnlockDescription')}
                  />
                </div>
                <div className="min-w-0 rounded-2xl border border-line bg-surface-muted/50 p-4">
                  <Switch
                    id="demo-disabled-switch"
                    checked={false}
                    onCheckedChange={() => undefined}
                    label={t('designSystem.forms.automaticExchange')}
                    description={t('designSystem.forms.automaticExchangeDescription')}
                    disabled
                  />
                </div>
              </CardContent>
            </Card>
          </DemoSection>

          <DemoSection
            id="feedback"
            index="04"
            eyebrow={t('designSystem.sections.feedback.eyebrow')}
            title={t('designSystem.sections.feedback.title')}
            description={t('designSystem.sections.feedback.description')}
          >
            <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
              <Card>
                <CardHeader>
                  <CardTitle>{t('designSystem.feedback.overlaysTitle')}</CardTitle>
                  <CardDescription>
                    {t('designSystem.feedback.overlaysDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Button
                      variant="secondary"
                      leftIcon={<Layers3 className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => setDialogOpen(true)}
                    >
                      {t('designSystem.feedback.openDialog')}
                    </Button>
                    <Button
                      variant="secondary"
                      leftIcon={<WalletCards className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => setDrawerOpen(true)}
                    >
                      {t('designSystem.feedback.openDrawer')}
                    </Button>
                    <Button
                      variant="secondary"
                      leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => setSheetOpen(true)}
                    >
                      {t('designSystem.feedback.openSheet')}
                    </Button>
                    <Button
                      variant="danger"
                      leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => setConfirmOpen(true)}
                    >
                      {t('designSystem.feedback.openConfirmation')}
                    </Button>
                  </div>
                  <p role="status" className="mt-4 text-sm leading-6 text-content-muted">
                    {t(
                      confirmStatus === 'archived'
                        ? 'designSystem.feedback.archivedMessage'
                        : 'designSystem.feedback.idleMessage',
                    )}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t('designSystem.feedback.emptyStateTitle')}</CardTitle>
                  <CardDescription>
                    {t('designSystem.feedback.emptyStateDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <EmptyState
                    icon={WalletCards}
                    title={t('designSystem.feedback.noWallets')}
                    description={t(
                      walletCreated
                        ? 'designSystem.feedback.walletCreatedMessage'
                        : 'designSystem.feedback.createWalletMessage',
                    )}
                    className="min-w-0 px-4 py-10"
                    action={
                      <Button
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setWalletCreated(true)}
                      >
                        {t('designSystem.feedback.createWallet')}
                      </Button>
                    }
                  />
                </CardContent>
              </Card>
            </div>

            <Card className="mt-5">
              <CardHeader>
                <CardTitle>{t('designSystem.feedback.loadingSkeletonsTitle')}</CardTitle>
                <CardDescription>
                  {t('designSystem.feedback.loadingSkeletonsDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div
                  role="status"
                  aria-label={t('designSystem.feedback.loadingTransactionSummary')}
                >
                  <span className="sr-only">
                    {t('designSystem.feedback.loadingTransactionSummarySr')}
                  </span>
                  <div aria-hidden="true" className="rounded-2xl border border-line bg-surface p-5">
                    <Skeleton variant="rectangular" className="h-12 w-12 rounded-xl" />
                    <div className="mt-5">
                      <SkeletonText lines={3} />
                    </div>
                  </div>
                </div>
                <div role="status" aria-label={t('designSystem.feedback.loadingContentCard')}>
                  <span className="sr-only">{t('designSystem.feedback.loadingContentCardSr')}</span>
                  <SkeletonCard />
                </div>
              </CardContent>
            </Card>
          </DemoSection>

          <DemoSection
            id="data-display"
            index="05"
            eyebrow={t('designSystem.sections.dataDisplay.eyebrow')}
            title={t('designSystem.sections.dataDisplay.title')}
            description={t('designSystem.sections.dataDisplay.description')}
          >
            <div className="grid min-w-0 gap-5">
              <div className="grid min-w-0 gap-5 md:grid-cols-3">
                {cardVariants.map((card) => (
                  <Card key={card.variant} variant={card.variant} className="h-full min-w-0">
                    <CardHeader>
                      <div className="flex items-center justify-between gap-3">
                        <CardTitle>{t(card.titleKey)}</CardTitle>
                        <Badge variant="violet" size="sm">
                          {t(card.variantLabelKey)}
                        </Badge>
                      </div>
                      <CardDescription>{t(card.descriptionKey)}</CardDescription>
                    </CardHeader>
                    <CardFooter>
                      <code className="break-all text-[10px] text-content-muted">
                        variant=&quot;{card.variant}&quot;
                      </code>
                    </CardFooter>
                  </Card>
                ))}
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>{t('designSystem.dataDisplay.badgesTitle')}</CardTitle>
                  <CardDescription>
                    {t('designSystem.dataDisplay.badgesDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {badgeVariants.map((badge) => (
                    <Badge key={badge.variant} variant={badge.variant} dot>
                      {t(badge.labelKey)}
                    </Badge>
                  ))}
                  <Badge variant="primary" size="sm">
                    {t('designSystem.actions.small')}
                  </Badge>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t('designSystem.dataDisplay.tabsTitle')}</CardTitle>
                  <CardDescription>{t('designSystem.dataDisplay.tabsDescription')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <Tabs
                    items={tabItems}
                    value={activeTab}
                    onChange={(value) => setActiveTab(value)}
                    aria-label={t('designSystem.tabs.accountDetails')}
                    className="w-full min-w-0"
                  />
                </CardContent>
              </Card>

              <Card className="min-w-0">
                <CardHeader>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <CardTitle>{t('designSystem.transactions.recentTitle')}</CardTitle>
                      <CardDescription>
                        {t('designSystem.transactions.recentDescription', {
                          count: formatNumber(pageSize),
                        })}
                      </CardDescription>
                    </div>
                    <Badge variant="neutral" className="w-fit">
                      {t('designSystem.transactions.recordCount', {
                        count: visibleTransactions.length,
                      })}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="min-w-0 p-3 sm:p-5">
                  <ResponsiveTable
                    columns={transactionColumns}
                    data={visibleTransactions}
                    getRowId={(row) => row.id}
                    caption={t('designSystem.transactions.caption')}
                  />
                  <div className="mt-5 border-t border-line pt-5">
                    <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
                  </div>
                </CardContent>
              </Card>
            </div>
          </DemoSection>

          <DemoSection
            id="motion"
            index="06"
            eyebrow={t('designSystem.sections.motion.eyebrow')}
            title={t('designSystem.sections.motion.title')}
            description={t('designSystem.sections.motion.description')}
          >
            <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle>{t('designSystem.motion.previewTitle')}</CardTitle>
                  <CardDescription>{t('designSystem.motion.previewDescription')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <motion.button
                    type="button"
                    {...(prefersReducedMotion
                      ? {}
                      : { whileHover: { y: -3 }, whileTap: { scale: 0.97 } })}
                    onClick={() => setMotionPreviewLoaded((current) => !current)}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-control bg-primary-gradient px-4 text-sm font-semibold text-white shadow-glow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    {t(
                      motionPreviewLoaded
                        ? 'designSystem.motion.showLoading'
                        : 'designSystem.motion.revealContent',
                    )}
                  </motion.button>

                  <div aria-live="polite">
                    {motionPreviewLoaded ? (
                      <motion.div
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-income-50 text-income-700 dark:bg-income-500/15 dark:text-income-300">
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-content">
                            {t('designSystem.motion.upToDateTitle')}
                          </p>
                          <p className="mt-1 text-sm leading-6 text-content-muted">
                            {t('designSystem.motion.upToDateDescription')}
                          </p>
                        </div>
                      </motion.div>
                    ) : (
                      <div role="status" aria-label={t('designSystem.motion.loadingPreview')}>
                        <span className="sr-only">{t('designSystem.motion.loadingPreviewSr')}</span>
                        <SkeletonCard />
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              <motion.div
                {...(prefersReducedMotion
                  ? {}
                  : { whileHover: { y: -6 }, whileTap: { scale: 0.985 } })}
                className="min-w-0"
              >
                <Card className="h-full min-w-0 overflow-hidden">
                  <div className="h-2 w-full bg-primary-gradient" aria-hidden="true" />
                  <CardHeader className="pt-6">
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                        <Accessibility className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <CardTitle>{t('designSystem.motion.intentTitle')}</CardTitle>
                        <CardDescription>
                          {t('designSystem.motion.intentDescription')}
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Badge variant={prefersReducedMotion ? 'success' : 'violet'} dot>
                      {t(
                        prefersReducedMotion
                          ? 'designSystem.motion.reducedActive'
                          : 'designSystem.motion.reducedReady',
                      )}
                    </Badge>
                    <p className="mt-4 text-sm leading-6 text-content-muted">
                      {t(
                        prefersReducedMotion
                          ? 'designSystem.motion.reducedActiveDescription'
                          : 'designSystem.motion.reducedReadyDescription',
                      )}
                    </p>
                    <div className="mt-5 rounded-2xl border border-line bg-surface-muted/60 p-4">
                      <p className="text-xs font-bold uppercase tracking-wider text-content-muted">
                        {t('designSystem.motion.tokens')}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <code className="rounded-lg bg-surface px-2 py-1 text-[10px] text-content-muted">
                          duration-200
                        </code>
                        <code className="rounded-lg bg-surface px-2 py-1 text-[10px] text-content-muted">
                          ease-premium
                        </code>
                        <code className="rounded-lg bg-surface px-2 py-1 text-[10px] text-content-muted">
                          motion-reduce
                        </code>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            </div>
          </DemoSection>
        </div>

        <footer className="mt-16 flex flex-col gap-5 border-t border-line py-7 sm:mt-20 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-content">
              {t('designSystem.footer.title', { appName: t('common.appName') })}
            </p>
            <p className="mt-1 break-all text-xs text-content-muted">
              <Trans
                i18nKey="designSystem.footer.routeDescription"
                components={{ route: <code>/design-system</code> }}
              />
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-11 w-fit shrink-0 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-semibold text-content shadow-sm transition-colors hover:border-line-strong hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('designSystem.footer.backToOverview')}
          </Link>
        </footer>
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={t('designSystem.overlays.transferTitle')}
        description={t('designSystem.overlays.transferDescription')}
        closeLabel={t('designSystem.overlays.closeTransfer')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => setDialogOpen(false)}>
              {t('designSystem.overlays.confirmTransfer')}
            </Button>
          </>
        }
      >
        <dl className="divide-y divide-line-subtle rounded-2xl border border-line bg-surface-muted/50 px-4">
          {[
            {
              key: 'from',
              label: t('designSystem.overlays.from'),
              value: t('designSystem.fixtures.wallets.personal'),
            },
            {
              key: 'to',
              label: t('designSystem.overlays.to'),
              value: t('designSystem.fixtures.wallets.emergencyFund'),
            },
            {
              key: 'amount',
              label: t('designSystem.overlays.amount'),
              value: <Money amountMinor={50000} currency="USD" convert={false} />,
            },
            {
              key: 'arrival',
              label: t('designSystem.overlays.arrival'),
              value: t('designSystem.overlays.arrivalValue'),
            },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm text-content-muted">{item.label}</dt>
              <dd className="min-w-0 break-words text-right text-sm font-semibold text-content">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs leading-5 text-content-muted">
          {t('designSystem.overlays.transferDemoNotice')}
        </p>
      </Dialog>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        side="left"
        title={t('designSystem.overlays.walletDetailsTitle')}
        description={t('designSystem.overlays.walletDetailsDescription')}
        closeLabel={t('designSystem.overlays.closeWalletDetails')}
        footer={
          <Button fullWidth onClick={() => setDrawerOpen(false)}>
            {t('auth.done')}
          </Button>
        }
      >
        <div className="rounded-2xl border border-line bg-surface-muted/60 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
              <WalletCards className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-content">
                {t('designSystem.fixtures.wallets.personal')}
              </p>
              <p className="mt-0.5 text-xs text-content-muted">
                {t('designSystem.overlays.walletMeta', {
                  currency: 'USD',
                  accountType: t('designSystem.overlays.primaryAccount'),
                })}
              </p>
            </div>
          </div>
          <p className="mt-5 text-2xl font-bold tabular-nums text-content">
            <Money amountMinor={1248000} currency="USD" convert={false} />
          </p>
          <p className="mt-1 text-sm text-income-700 dark:text-income-300">
            <Money
              amountMinor={124000}
              currency="USD"
              convert={false}
              showPositiveSign
              className="text-income-700 dark:text-income-300"
            />{' '}
            {t('designSystem.overlays.thisMonth')}
          </p>
        </div>
        <div className="mt-5 space-y-3">
          {[
            'designSystem.overlays.transactionHistory',
            'designSystem.overlays.monthlyBudget',
            'designSystem.overlays.connectedAccounts',
          ].map((labelKey) => (
            <div
              key={labelKey}
              className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3"
            >
              <span className="min-w-0 break-words text-sm font-medium text-content">
                {t(labelKey)}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
            </div>
          ))}
        </div>
      </Drawer>

      <Drawer
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        side="bottom"
        title={t('common.quickAdd')}
        description={t('designSystem.overlays.quickAddDescription')}
        closeLabel={t('designSystem.overlays.closeQuickAdd')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSheetOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => setSheetOpen(false)}
              leftIcon={<Check className="h-4 w-4" aria-hidden="true" />}
            >
              {t('designSystem.feedback.createWallet')}
            </Button>
          </>
        }
      >
        <div className="grid min-w-0 gap-5 sm:grid-cols-2">
          <Input
            id="sheet-wallet-name"
            label={t('designSystem.overlays.walletName')}
            value={sheetWalletNameValue}
            onChange={(event) => setSheetWalletName(event.target.value)}
          />
          <Select
            id="sheet-wallet-currency"
            label={t('designSystem.overlays.currency')}
            defaultValue="USD"
            options={sheetCurrencyOptions}
          />
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          setConfirmStatus('archived');
        }}
        title={t('designSystem.overlays.archiveTitle')}
        description={t('designSystem.overlays.archiveDescription')}
        confirmLabel={t('designSystem.overlays.archiveConfirm')}
        cancelLabel={t('common.cancel')}
        tone="danger"
      />
    </MotionConfig>
  );
}
