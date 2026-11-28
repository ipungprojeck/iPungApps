import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Tabs } from '@/components/ui/Tabs';
import BudgetsPage from '@/features/budgets/BudgetsPage';
import SavingsPage from '@/features/savings/SavingsPage';

type PlanningTab = 'budgets' | 'savings';

const TAB_VALUES: PlanningTab[] = ['budgets', 'savings'];

export default function PlanningPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const active: PlanningTab = TAB_VALUES.includes(requested as PlanningTab)
    ? (requested as PlanningTab)
    : 'budgets';

  const selectTab = (next: PlanningTab) => {
    setParams(next === 'budgets' ? {} : { tab: next }, { replace: true });
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="mb-6 min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
          {t('planning.eyebrow')}
        </p>
        <h1 className="mt-2 text-title text-content">{t('navigation.planning')}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-content-muted">
          {t('planning.description')}
        </p>
      </header>

      <Tabs<PlanningTab>
        value={active}
        onChange={selectTab}
        aria-label={t('planning.tabsLabel')}
        items={[
          {
            value: 'budgets',
            label: t('navigation.budgets'),
            content: active === 'budgets' ? <BudgetsPage embedded /> : null,
          },
          {
            value: 'savings',
            label: t('navigation.savings'),
            content: active === 'savings' ? <SavingsPage embedded /> : null,
          },
        ]}
      />
    </div>
  );
}
