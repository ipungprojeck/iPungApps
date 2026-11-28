import { LogOut, ShieldCheck, SwatchBook } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { usePreferences } from '@/hooks/usePreferences';
import { TransactionEditor } from '@/features/transactions/TransactionEditor';
import { navigationGroups, mobilePrimaryNavigation } from './navigation';

interface ShellOverlaysProps {
  menuOpen: boolean;
  quickAddOpen: boolean;
  onCloseMenu: () => void;
  onCloseQuickAdd: () => void;
}

const showDesignSystem = import.meta.env.DEV;
const primaryPaths = mobilePrimaryNavigation.map((item) => item.to);
const drawerGroups = navigationGroups
  .map((group) => ({
    ...group,
    items: group.items.filter((item) => !primaryPaths.includes(item.to)),
  }))
  .filter((group) => group.items.length > 0);

const rowClass =
  'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors duration-200 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none';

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
        <div className="flex min-h-full flex-col gap-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Logo />

          <div className="flex flex-col gap-5">
            {drawerGroups.map((group) => (
              <section key={group.labelKey} aria-labelledby={`menu-group-${group.labelKey}`}>
                <p
                  id={`menu-group-${group.labelKey}`}
                  className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-content-subtle"
                >
                  {t(group.labelKey)}
                </p>
                <nav className="space-y-0.5" aria-label={t(group.labelKey)}>
                  {group.items.map(({ to, labelKey, icon: Icon, end }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      onClick={onCloseMenu}
                      className={({ isActive }) =>
                        cn(
                          rowClass,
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
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                              isActive
                                ? 'bg-primary-gradient text-white shadow-glow'
                                : 'bg-surface-muted text-content-muted',
                            )}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">{t(labelKey)}</span>
                        </>
                      )}
                    </NavLink>
                  ))}
                </nav>
              </section>
            ))}
            {showDesignSystem && (
              <section aria-labelledby="menu-group-development">
                <p
                  id="menu-group-development"
                  className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-content-subtle"
                >
                  {t('navigation.groups.development')}
                </p>
                <NavLink
                  to="/design-system"
                  onClick={onCloseMenu}
                  className={({ isActive }) =>
                    cn(
                      rowClass,
                      isActive
                        ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200'
                        : 'text-content-muted hover:bg-surface-muted hover:text-content',
                    )
                  }
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-content-muted">
                    <SwatchBook className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{t('navigation.designSystem')}</span>
                </NavLink>
              </section>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-surface-muted/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-content-muted">
              {t('settings.theme')}
            </p>
            <ThemeToggle
              className="mt-3"
              onChange={(theme) => {
                void saveTheme(theme).catch(() => toast.error(t('settings.saveFailed')));
              }}
            />
          </div>

          <div className="mt-auto space-y-3">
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
        </div>
      </Drawer>

      <TransactionEditor open={quickAddOpen} onClose={onCloseQuickAdd} initialType="expense" />
    </>
  );
}
