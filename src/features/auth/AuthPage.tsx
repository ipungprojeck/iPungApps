import { ArrowLeft, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { AuthLanguageMenu } from '@/features/auth/AuthLanguageMenu';
import { changeLanguage } from '@/i18n';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { getInternalReturnPath } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/store/uiStore';
import { useAuthStore } from '@/store/authStore';
import {
  listLocalProfiles,
  type AuthResult,
  type RecoveryResult,
  type RegisterResult,
} from '@/lib/auth';
import type { AuthUser } from '@/types';
import { LoginForm, RecoveryForm, RegisterForm } from './AuthForms';

const AuthArtwork = lazy(() =>
  import('./AuthArtwork').then((module) => ({ default: module.AuthArtwork })),
);
const RecoveryCodeDialog = lazy(() =>
  import('./RecoveryCodeDialog').then((module) => ({ default: module.RecoveryCodeDialog })),
);

type AuthMode = 'login' | 'register' | 'recovery';

interface RecoveryDialogState {
  code: string;
  titleKey: 'auth.accountCreated' | 'auth.passwordReset';
  descriptionKey: 'auth.accountCreatedDescription' | 'auth.passwordResetDescription';
  after: 'register' | 'recovery';
  identifier?: string;
}

export default function AuthPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const showArtwork = useMediaQuery('(min-width: 1024px)');
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const [mode, setMode] = useState<AuthMode>('login');
  const [identifier, setIdentifier] = useState('');
  const [profiles, setProfiles] = useState<AuthUser[]>([]);
  const [registration, setRegistration] = useState<AuthResult | null>(null);
  const [recoveryDialog, setRecoveryDialog] = useState<RecoveryDialogState | null>(null);
  const requestedPath = (location.state as { from?: string } | null)?.from;
  const from = getInternalReturnPath(requestedPath);
  const themeIcon =
    theme === 'light' ? (
      <Sun className="h-5 w-5" aria-hidden="true" />
    ) : theme === 'dark' ? (
      <Moon className="h-5 w-5" aria-hidden="true" />
    ) : (
      <Monitor className="h-5 w-5" aria-hidden="true" />
    );

  useEffect(() => {
    void listLocalProfiles()
      .then(setProfiles)
      .catch(() => setProfiles([]));
  }, []);

  const completeAuthentication = (result: AuthResult) => {
    useUIStore.getState().setTheme(result.settings.theme);
    void changeLanguage(result.user.locale);
    useAuthStore.getState().signIn(result.user, result.settings);
    navigate(from, { replace: true });
  };

  const handleRegistered = (result: RegisterResult) => {
    setRegistration(result);
    setRecoveryDialog({
      code: result.recoveryCode,
      titleKey: 'auth.accountCreated',
      descriptionKey: 'auth.accountCreatedDescription',
      after: 'register',
    });
  };

  const handleRecovered = (result: RecoveryResult) => {
    setIdentifier(result.user.email);
    setRecoveryDialog({
      code: result.recoveryCode,
      titleKey: 'auth.passwordReset',
      descriptionKey: 'auth.passwordResetDescription',
      after: 'recovery',
      identifier: result.user.email,
    });
  };

  const closeRecoveryDialog = () => {
    const dialog = recoveryDialog;
    setRecoveryDialog(null);
    if (dialog?.after === 'register' && registration) {
      completeAuthentication(registration);
      return;
    }
    setIdentifier(dialog?.identifier ?? '');
    setMode('login');
  };

  const heading =
    mode === 'register'
      ? { title: t('auth.createAccount'), description: t('auth.registerDescription') }
      : mode === 'recovery'
        ? { title: t('auth.resetPassword'), description: t('auth.resetDescription') }
        : { title: t('auth.welcomeBack'), description: t('auth.loginDescription') };

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-content lg:grid lg:grid-cols-[46%_54%]">
      {showArtwork && (
        <Suspense fallback={null}>
          <AuthArtwork />
        </Suspense>
      )}
      <main className="relative flex min-h-screen min-w-0 flex-col px-4 py-5 sm:px-8 sm:py-8 lg:px-10 xl:px-16">
        <div
          className="absolute inset-x-0 top-0 h-56 bg-mesh opacity-50 lg:hidden"
          aria-hidden="true"
        />
        <header className="relative z-10 flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <Logo compact className="shrink-0" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-lg font-bold leading-tight tracking-tight text-slate-950 dark:text-white">
                {t('common.appNamePrefix')}
                <span className="text-brand-700 dark:text-brand-400">
                  {t('common.appNameSuffix')}
                </span>
              </span>
              <span className="hidden text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 sm:block">
                {t('common.financeBusiness')}
              </span>
            </span>
          </div>
          <div className="relative ml-auto flex shrink-0 items-center gap-2">
            <AuthLanguageMenu className="sm:hidden" />
            <button
              type="button"
              aria-label={`${t('settings.theme')}: ${t(`common.${theme}Mode`)}`}
              title={t(`common.${theme}Mode`)}
              onClick={() => {
                setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light');
              }}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-muted/70 text-content shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 sm:hidden"
            >
              {themeIcon}
            </button>
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <ThemeToggle compact className="hidden sm:inline-flex" />
          </div>
        </header>

        <div className="relative z-10 mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col justify-center py-10">
          <div className="w-full min-w-0 rounded-[1.75rem] border border-line bg-surface/90 p-5 shadow-elevated backdrop-blur-xl sm:p-8">
            {mode !== 'recovery' && (
              <div
                className="mb-7 grid grid-cols-2 rounded-2xl bg-surface-muted p-1"
                role="group"
                aria-label={t('auth.authentication')}
              >
                {(['login', 'register'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={mode === item}
                    onClick={() => setMode(item)}
                    className={cn(
                      'relative min-h-10 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
                      mode === item
                        ? 'bg-surface text-brand-700 shadow-sm dark:text-brand-200'
                        : 'text-content-muted hover:text-content',
                    )}
                  >
                    {item === 'login' ? t('auth.signIn') : t('auth.register')}
                  </button>
                ))}
              </div>
            )}

            {mode === 'recovery' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-content-muted hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t('auth.backToLogin')}
              </button>
            )}

            <div key={mode} className="animate-auth-enter">
              <div className="mb-6">
                <h1 className="break-words text-title text-content">{heading.title}</h1>
                <p className="mt-2 break-words text-sm leading-relaxed text-content-muted">
                  {heading.description}
                </p>
              </div>

              {mode === 'login' && (
                <LoginForm
                  key={identifier}
                  initialIdentifier={identifier}
                  onAuthenticated={completeAuthentication}
                  onModeChange={setMode}
                />
              )}
              {mode === 'register' && (
                <RegisterForm onRegistered={handleRegistered} onModeChange={setMode} />
              )}
              {mode === 'recovery' && (
                <RecoveryForm
                  key={identifier}
                  initialIdentifier={identifier}
                  onRecovered={handleRecovered}
                  onModeChange={setMode}
                />
              )}
            </div>

            {mode === 'login' && (
              <p className="mt-6 text-center text-sm text-content-muted">
                {t('auth.noAccount')}{' '}
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-brand-300"
                >
                  {t('auth.register')}
                </button>
              </p>
            )}

            {mode === 'login' && profiles.length > 0 && (
              <section
                className="mt-7 border-t border-line pt-6"
                aria-labelledby="local-profiles-title"
              >
                <h2
                  id="local-profiles-title"
                  className="text-xs font-semibold uppercase tracking-[0.14em] text-content-subtle"
                >
                  {t('auth.localProfiles')}
                </h2>
                <div className="mt-3 grid gap-2">
                  {profiles.map((profile) => (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => setIdentifier(profile.email)}
                      className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-brand-200 hover:bg-brand-50/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-[0.99] dark:hover:border-brand-500/30 dark:hover:bg-brand-500/10"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-xs font-bold text-brand-700 dark:text-brand-200">
                        {profile.displayName.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-content">
                          {profile.displayName}
                        </span>
                        <span className="block truncate text-xs text-content-muted">
                          @{profile.username}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>

          <p className="mt-6 flex min-w-0 flex-wrap items-center justify-center gap-2 text-center text-xs text-content-muted">
            <ShieldCheck className="h-4 w-4 shrink-0 text-income-700" aria-hidden="true" />
            <span className="min-w-0 break-words">{t('auth.localFirstDescription')}</span>
          </p>
        </div>
      </main>

      {recoveryDialog && (
        <Suspense fallback={null}>
          <RecoveryCodeDialog
            open
            code={recoveryDialog.code}
            title={t(recoveryDialog.titleKey)}
            description={t(recoveryDialog.descriptionKey)}
            onClose={closeRecoveryDialog}
          />
        </Suspense>
      )}
    </div>
  );
}
