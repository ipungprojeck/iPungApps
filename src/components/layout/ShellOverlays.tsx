import { Coins, LogOut, ShieldCheck, SwatchBook } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { PreferenceControls } from '@/components/ui/PreferenceSelectors';
import { usePreferences } from '@/hooks/usePreferences';
import { TransactionEditor } from '@/features/transactions/TransactionEditor';
import { navigation } from './navigation';

interface ShellOverlaysProps {
  menuOpen: boolean;
  quickAddOpen: boolean;
  onCloseMenu: () => void;
  onCloseQuickAdd: () => void;
}

export default function ShellOverlays({
  menuOpen,
  quickAddOpen,
  onCloseMenu,
  onCloseQuickAdd,
}: ShellOverlaysProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const { saveTheme } = usePreferences();

  return (
    <>
      <Drawer
        id="mobile-navigation"
        open={menuOpen}
        onClose={onCloseMenu}
        side="left"
        title={t('shell.menu')}
        description={t('common.financeBusiness')}
        closeLabel={t('common.closeMenu')}
      >
        <div className="space-y-6">
          <Logo />
          <nav className="space-y-1.5" aria-label={t('common.mobileNavigation')}>
            {navigation.map(({ to, labelKey, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={onCloseMenu}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-12 items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-all duration-200 ease-premium active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none',
                    isActive
                      ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200'
                      : 'text-content-muted hover:bg-surface-muted hover:text-content',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors',
                        isActive
                          ? 'bg-primary-gradient text-white shadow-glow'
                          : 'bg-surface-muted text-content-muted',
                      )}
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span>{t(labelKey)}</span>
                  </>
                )}
              </NavLink>
            ))}
            <NavLink
              to="/settings/currencies"
              onClick={onCloseMenu}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-all duration-200 ease-premium active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none',
                  isActive
                    ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200'
                    : 'text-content-muted hover:bg-surface-muted hover:text-content',
                )
              }
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-content-muted">
                <Coins className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              {t('navigation.currencies')}
            </NavLink>
            <NavLink
              to="/design-system"
              onClick={onCloseMenu}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-all duration-200 ease-premium active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none',
                  isActive
                    ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200'
                    : 'text-content-muted hover:bg-surface-muted hover:text-content',
                )
              }
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-content-muted">
                <SwatchBook className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              {t('navigation.designSystem')}
            </NavLink>
          </nav>
          <div className="rounded-2xl border border-line bg-surface-muted/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-content-muted">
              {t('settings.appearance')}
            </p>
            <ThemeToggle
              className="mt-3"
              onChange={(theme) => {
                void saveTheme(theme).catch(() => toast.error(t('settings.saveFailed')));
              }}
            />
            <div className="mt-4 grid gap-3">
              <PreferenceControls />
            </div>
          </div>
          {user && (
            <div className="rounded-2xl border border-line bg-surface-muted/60 p-4">
              <p className="truncate text-sm font-semibold text-content">{user.displayName}</p>
              <p className="mt-0.5 truncate text-xs text-content-muted">{user.email}</p>
              <Button
                variant="secondary"
                fullWidth
                className="mt-3"
                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                onClick={() => {
                  onCloseMenu();
                  signOut();
                }}
              >
                {t('auth.logout')}
              </Button>
            </div>
          )}
          <div className="flex items-center gap-3 px-1 text-sm text-content-muted">
            <ShieldCheck
              className="h-4 w-4 text-income-700 dark:text-income-400"
              aria-hidden="true"
            />
            {t('common.localFirst')}
          </div>
        </div>
      </Drawer>

      <TransactionEditor open={quickAddOpen} onClose={onCloseQuickAdd} initialType="expense" />
    </>
  );
}
