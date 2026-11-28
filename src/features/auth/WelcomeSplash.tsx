import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/ui/Logo';
import { cn } from '@/lib/utils';

const SESSION_KEY = 'ipungapps-welcome-seen';
const DURATION = 1600;

export function WelcomeSplash() {
  const { t } = useTranslation();
  const appName = t('common.appName');
  const [visible, setVisible] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) !== 'true';
    } catch {
      return true;
    }
  });
  const [mounted, setMounted] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!visible) return;
    try {
      sessionStorage.setItem(SESSION_KEY, 'true');
    } catch {
      // sessionStorage unavailable; splash will show again next load
    }
    const timer = window.setTimeout(() => setClosing(true), DURATION);
    return () => window.clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => setVisible(false), 320);
    return () => window.clearTimeout(timer);
  }, [closing]);

  if (!visible || !mounted) return null;

  return (
    <div
      className={cn(
        'fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-primary-gradient px-6 text-white transition-opacity duration-300',
        closing && 'pointer-events-none opacity-0',
      )}
      role="status"
      aria-live="polite"
    >
      <div className="absolute inset-0 bg-mesh opacity-80" aria-hidden="true" />
      <div
        className="animate-art-drift-a absolute -left-24 top-16 h-72 w-72 rounded-full bg-white/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="animate-art-drift-b absolute -right-20 bottom-10 h-80 w-80 rounded-full bg-fuchsia-300/20 blur-3xl"
        aria-hidden="true"
      />

      <button
        type="button"
        onClick={() => setClosing(true)}
        className="absolute right-5 top-5 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transform-none motion-reduce:transition-none sm:right-8 sm:top-8"
      >
        {t('auth.skip')}
      </button>

      <div className="relative z-10 flex w-full max-w-xl flex-col items-center text-center">
        <div className="animate-auth-pop">
          <Logo compact className="[&>span]:h-20 [&>span]:w-20 [&_svg]:h-12 [&_svg]:w-12" />
        </div>

        <h1
          className="mt-7 flex text-4xl font-bold tracking-[-0.045em] sm:text-5xl"
          aria-label={appName}
        >
          {appName.split('').map((letter, index) => (
            <span
              key={`${letter}-${index}`}
              className="animate-auth-fade"
              style={{ animationDelay: `${0.15 + index * 0.045}s` }}
              aria-hidden="true"
            >
              {letter}
            </span>
          ))}
        </h1>
        <p
          className="animate-auth-fade mt-3 text-base font-medium text-indigo-100 sm:text-lg"
          style={{ animationDelay: '0.5s' }}
        >
          {t('auth.tagline')}
        </p>

        <div
          className="mt-10 h-1.5 w-48 overflow-hidden rounded-pill bg-white/20"
          role="progressbar"
          aria-label={t('auth.preparing')}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="animate-splash-progress h-full rounded-pill bg-white shadow-glow"
            style={{ animationDuration: `${DURATION}ms` }}
          />
        </div>
      </div>
    </div>
  );
}
