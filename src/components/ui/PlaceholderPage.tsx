import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, Blocks } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from './Button';

export interface PlaceholderPageProps {
  moduleKey: string;
  icon: LucideIcon;
}

export function PlaceholderPage({ moduleKey, icon: Icon }: PlaceholderPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const module = t(moduleKey);
  useDocumentTitle(module);

  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center px-4 py-16 text-center sm:px-6 sm:py-24 lg:px-8">
      <div className="mb-7 flex h-16 w-16 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-700 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-400">
        <Icon className="h-7 w-7" aria-hidden="true" />
      </div>
      <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
        <Blocks className="h-3.5 w-3.5" aria-hidden="true" />
        {t('placeholder.planned')}
      </span>
      <h1 className="text-balance text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
        {t('placeholder.title', { module })}
      </h1>
      <p className="mt-5 max-w-xl text-pretty text-base leading-7 text-slate-600 sm:text-lg dark:text-slate-300">
        {t('placeholder.description', { module })}
      </p>
      <Button className="mt-8" onClick={() => navigate('/')}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('placeholder.backToOverview')}
      </Button>
    </section>
  );
}
