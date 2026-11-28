import {
  ArrowLeft,
  ArrowUpRight,
  Code2,
  Database,
  HardDrive,
  LockKeyhole,
  WifiOff,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Logo } from '@/components/ui/Logo';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { APP_NAME, APP_VERSION } from '@/lib/app-info';

export default function AboutPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('navigation.about'));
  const navigate = useNavigate();

  const facts = [
    {
      icon: HardDrive,
      title: t('about.localFirst'),
      description: t('about.localFirstDescription'),
    },
    {
      icon: LockKeyhole,
      title: t('about.privacy'),
      description: t('about.privacyDescription'),
    },
    {
      icon: WifiOff,
      title: t('about.offline'),
      description: t('about.offlineDescription'),
    },
    {
      icon: Code2,
      title: t('about.stack'),
      description: t('about.stackDescription'),
    },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <Link
        to="/settings"
        className="inline-flex items-center gap-2 text-sm font-medium text-content-muted transition-colors hover:text-content"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('about.back')}
      </Link>

      <header className="mt-6 flex flex-col gap-6 rounded-3xl border border-line bg-surface p-6 shadow-soft sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="flex items-start gap-4">
          <Logo compact className="scale-125" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
              {t('about.eyebrow')}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-content sm:text-3xl">{t('about.title')}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant="primary">{t('about.version', { version: APP_VERSION })}</Badge>
              <Badge variant="neutral">{APP_NAME}</Badge>
            </div>
          </div>
        </div>
        <p className="max-w-sm text-sm leading-6 text-content-muted">{t('about.description')}</p>
      </header>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {facts.map(({ icon: Icon, title, description }) => (
          <Card key={title} className="h-full">
            <CardContent className="p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-base font-semibold text-content">{title}</h2>
              <p className="mt-1.5 text-sm leading-6 text-content-muted">{description}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-brand-500" aria-hidden="true" />
            {t('about.storage')}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-sm leading-6 text-content-muted">
            {t('about.exportDescription')}
          </p>
          <Button
            variant="secondary"
            rightIcon={<ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/settings?tab=data')}
          >
            {t('about.export')}
          </Button>
        </CardContent>
      </Card>

      <div className="mt-6 flex justify-end">
        <Button variant="ghost" onClick={() => navigate('/settings')}>
          {t('about.back')}
        </Button>
      </div>
    </div>
  );
}
