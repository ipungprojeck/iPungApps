import { ArrowLeft, Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from '@/components/ui/Button';

export default function NotFoundPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  useDocumentTitle(t('notFound.eyebrow'));

  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center px-4 py-20 text-center sm:px-6 sm:py-28 lg:px-8">
      <p className="text-[7rem] font-black leading-none tracking-tighter text-brand-100 sm:text-[10rem] dark:text-brand-900">
        404
      </p>
      <span className="-mt-5 mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-soft dark:bg-slate-900 dark:text-brand-400">
        <Compass className="h-6 w-6" aria-hidden="true" />
      </span>
      <h1 className="text-balance text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
        {t('notFound.title')}
      </h1>
      <p className="mt-4 text-base leading-7 text-slate-600 dark:text-slate-300">
        {t('notFound.description')}
      </p>
      <Button className="mt-8" onClick={() => navigate('/')}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('common.goHome')}
      </Button>
    </section>
  );
}
