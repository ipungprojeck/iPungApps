import { useTranslation } from 'react-i18next';
import { Skeleton, SkeletonCard } from './Skeleton';

export function PageLoader() {
  const { t } = useTranslation();

  return (
    <div
      className="min-h-[60vh] bg-canvas px-4 py-8 sm:px-6 lg:px-8"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">{t('common.loading')}</span>
      <div className="mx-auto max-w-7xl space-y-6" aria-hidden="true">
        <div className="rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <Skeleton variant="text" className="h-5 w-32" />
          <Skeleton variant="text" className="mt-5 h-10 w-3/4 max-w-xl" />
          <Skeleton variant="text" className="mt-3 h-4 w-full max-w-2xl" />
          <Skeleton variant="text" className="mt-2 h-4 w-2/3 max-w-lg" />
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    </div>
  );
}
