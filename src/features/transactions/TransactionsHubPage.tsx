import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Tabs } from '@/components/ui/Tabs';
import CategoriesPage from '@/features/categories/CategoriesPage';
import RecurringPage from '@/features/recurring/RecurringPage';
import TransactionsPage from './TransactionsPage';

type TransactionsTab = 'all' | 'recurring' | 'categories';

const TAB_VALUES: TransactionsTab[] = ['all', 'recurring', 'categories'];

export default function TransactionsHubPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const active: TransactionsTab = TAB_VALUES.includes(requested as TransactionsTab)
    ? (requested as TransactionsTab)
    : 'all';

  const selectTab = (next: TransactionsTab) => {
    setParams(next === 'all' ? {} : { tab: next }, { replace: true });
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="mb-6 min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
          {t('common.workspace')}
        </p>
        <h1 className="mt-2 text-title text-content">{t('navigation.transactions')}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-content-muted">
          {t('transactions.description')}
        </p>
      </header>

      <Tabs<TransactionsTab>
        value={active}
        onChange={selectTab}
        aria-label={t('transactions.tabs.label')}
        items={[
          {
            value: 'all',
            label: t('transactions.tabs.all'),
            content: active === 'all' ? <TransactionsPage embedded /> : null,
          },
          {
            value: 'recurring',
            label: t('transactions.tabs.recurring'),
            content: active === 'recurring' ? <RecurringPage embedded /> : null,
          },
          {
            value: 'categories',
            label: t('transactions.tabs.categories'),
            content: active === 'categories' ? <CategoriesPage embedded /> : null,
          },
        ]}
      />
    </div>
  );
}
