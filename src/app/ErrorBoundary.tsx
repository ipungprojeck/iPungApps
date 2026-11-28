import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message?: string;
}

interface ErrorFallbackProps {
  message: string | undefined;
}

function ErrorFallback({ message }: ErrorFallbackProps) {
  const { t } = useTranslation();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-soft sm:p-12 dark:border-slate-800 dark:bg-slate-900">
        <Logo className="mx-auto mb-10" />
        <span className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
          {t('error.title')}
        </h1>
        <p className="mx-auto mt-4 max-w-sm leading-7 text-slate-600 dark:text-slate-300">
          {t('error.description')}
        </p>
        {message && (
          <details className="mt-6 rounded-xl bg-slate-50 p-4 text-left text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <summary className="cursor-pointer font-medium">{t('error.details')}</summary>
            <p className="mt-2 break-words">{message}</p>
          </details>
        )}
        <Button className="mt-8" onClick={() => window.location.reload()}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t('common.tryAgain')}
        </Button>
      </section>
    </main>
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('iPungApps render error', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return <ErrorFallback message={this.state.message} />;
  }
}
