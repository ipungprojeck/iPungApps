import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'framer-motion';
import {
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  SwatchBook,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useMoney } from '@/hooks/useMoney';
import { usePreferences } from '@/hooks/usePreferences';
import { runDueRecurringTransactions } from '@/lib/recurring-service';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/store/uiStore';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { PreferenceControls } from '@/components/ui/PreferenceSelectors';
import type { ThemePreference } from '@/types';
import { DebtNotifications } from '@/features/debts/DebtNotifications';
import { InstallPromptBanner } from './InstallPromptBanner';
import { navigation } from './navigation';

const ShellOverlays = lazy(() => import('./ShellOverlays'));

function SidebarLink({
  to,
  label,
  icon: Icon,
  end,
  collapsed,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: typeof SwatchBook;
  end: boolean;
  collapsed: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      aria-label={label}
      title={label}
      className={({ isActive }) =>
        cn(
          'group relative flex min-h-12 items-center justify-center rounded-2xl px-2 text-sm font-semibold transition-all duration-200 ease-premium active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none lg:px-3',
          !collapsed && 'lg:justify-start',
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
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all duration-200 ease-premium',
              isActive
                ? 'bg-primary-gradient text-white shadow-glow'
                : 'bg-surface-muted text-content-muted group-hover:bg-surface group-hover:text-content',
            )}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </span>
          <span
            className={cn(
              'ml-3 hidden min-w-0 flex-1 truncate text-left lg:block',
              collapsed && 'lg:hidden',
            )}
          >
            {label}
          </span>
          {isActive && !collapsed && (
            <span
              className="ml-auto hidden h-1.5 w-1.5 rounded-full bg-brand-500 lg:block"
              aria-hidden="true"
            />
          )}
        </>
      )}
    </NavLink>
  );
}

function SidebarContent({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const { saveTheme } = usePreferences();

  const handleThemeChange = (theme: ThemePreference) => {
    void saveTheme(theme).catch(() => toast.error(t('settings.saveFailed')));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-20 shrink-0 items-center justify-center border-b border-line px-3 lg:justify-start lg:px-5">
        <Logo compact />
        {!collapsed && (
          <div className="ml-3 hidden min-w-0 lg:block">
            <p className="truncate text-lg font-bold tracking-tight text-content">
              {t('common.appNamePrefix')}
              <span className="text-gradient">{t('common.appNameSuffix')}</span>
            </p>
            <p className="truncate text-[11px] font-medium text-content-muted">
              {t('common.financeBusiness')}
            </p>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
        {!collapsed && (
          <p className="mb-3 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-content-subtle lg:block">
            {t('common.workspace')}
          </p>
        )}
        <nav className="space-y-1.5" aria-label={t('common.primaryNavigation')}>
          {navigation.map(({ to, labelKey, icon, end }) => (
            <SidebarLink
              key={to}
              to={to}
              label={t(labelKey)}
              icon={icon}
              end={end}
              collapsed={collapsed}
            />
          ))}
        </nav>
      </div>

      <div className="shrink-0 border-t border-line p-3">
        {!collapsed && user && (
          <div className="mb-3 hidden rounded-2xl border border-line bg-surface-muted/60 p-3 lg:block">
            <p className="truncate text-sm font-semibold text-content">{user.displayName}</p>
            <p className="mt-0.5 truncate text-[11px] text-content-muted">{user.email}</p>
            <Button
              variant="ghost"
              size="sm"
              fullWidth
              className="mt-2 justify-start"
              leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
              onClick={signOut}
            >
              {t('auth.logout')}
            </Button>
          </div>
        )}
        {collapsed && (
          <Button
            variant="ghost"
            size="icon"
            className="mx-auto hidden lg:inline-flex"
            aria-label={t('auth.logout')}
            title={t('auth.logout')}
            onClick={signOut}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
        <SidebarLink
          to="/design-system"
          label={t('navigation.designSystem')}
          icon={SwatchBook}
          end={false}
          collapsed={collapsed}
        />
        {!collapsed && (
          <div className="mt-3 hidden rounded-2xl border border-line bg-surface-muted/60 p-3 lg:block">
            <div className="mb-3 flex items-center gap-2 text-xs font-medium text-content-muted">
              <ShieldCheck
                className="h-4 w-4 text-income-700 dark:text-income-400"
                aria-hidden="true"
              />
              {t('common.localFirst')}
            </div>
            <ThemeToggle compact onChange={handleThemeChange} />
          </div>
        )}
        {collapsed && (
          <div className="mt-3 hidden justify-center lg:flex">
            <ShieldCheck
              className="h-4 w-4 text-income-700 dark:text-income-400"
              aria-label={t('common.localFirst')}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function MobileBottomNavigation({
  menuOpen,
  onOpenMenu,
  onOpenQuickAdd,
}: {
  menuOpen: boolean;
  onOpenMenu: () => void;
  onOpenQuickAdd: () => void;
}) {
  const { t } = useTranslation();
  const items = navigation.filter((item) => ['/', '/transactions', '/wallets'].includes(item.to));

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 md:hidden"
      aria-label={t('common.mobileNavigation')}
    >
      <div
        className="glass border-t border-line px-2 pt-2 shadow-elevated"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end">
          {items.slice(0, 2).map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={t(labelKey)}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-colors duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none',
                  isActive
                    ? 'text-brand-700 dark:text-brand-300'
                    : 'text-content-muted hover:text-content',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                  <span className="max-w-full truncate px-1">{t(labelKey)}</span>
                </>
              )}
            </NavLink>
          ))}

          <div className="flex justify-center">
            <Button
              size="icon"
              aria-label={t('common.quickAdd')}
              onClick={onOpenQuickAdd}
              className="-mt-7 h-14 w-14 rounded-2xl border-4 border-canvas shadow-elevated"
            >
              <Plus className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
            </Button>
          </div>

          {items.slice(2).map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={t(labelKey)}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-colors duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none',
                  isActive
                    ? 'text-brand-700 dark:text-brand-300'
                    : 'text-content-muted hover:text-content',
                )
              }
            >
              <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
              <span className="max-w-full truncate px-1">{t(labelKey)}</span>
            </NavLink>
          ))}

          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={t('shell.menu')}
            aria-expanded={menuOpen}
            className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold text-content-muted transition-colors duration-200 hover:text-content active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span className="max-w-full truncate px-1">{t('shell.more')}</span>
          </button>
        </div>
      </div>
    </nav>
  );
}

export function AppLayout() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);
  const user = useAuthStore((state) => state.user);
  const { saveTheme } = usePreferences();
  const { baseCurrency, rates } = useMoney();
  const [menuOverlay, setMenuOverlay] = useState({ open: false, routeKey: location.key });
  const [quickAddOverlay, setQuickAddOverlay] = useState({ open: false, routeKey: location.key });
  const mobileMenuOpen = menuOverlay.open && menuOverlay.routeKey === location.key;
  const quickAddOpen = quickAddOverlay.open && quickAddOverlay.routeKey === location.key;
  const setMobileMenuOpen = (open: boolean) => setMenuOverlay({ open, routeKey: location.key });
  const setQuickAddOpen = (open: boolean) => setQuickAddOverlay({ open, routeKey: location.key });

  const handleThemeChange = (theme: ThemePreference) => {
    void saveTheme(theme).catch(() => toast.error(t('settings.saveFailed')));
  };

  useEffect(() => {
    if (!user) return;
    const runDue = () => {
      void runDueRecurringTransactions(user.id, { baseCurrency, rates }).catch(() => undefined);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') runDue();
    };

    runDue();
    const intervalId = window.setInterval(runDue, 60_000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, baseCurrency, rates]);

  const currentItem = navigation.find((item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
  );
  const pageTitle =
    location.pathname === '/settings/currencies'
      ? t('navigation.currencies')
      : location.pathname === '/settings/about'
        ? t('navigation.about')
        : location.pathname === '/design-system'
          ? t('navigation.designSystem')
          : currentItem
            ? t(currentItem.labelKey)
            : t('common.workspace');

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-canvas text-content">
        <a
          href="#main-content"
          className="fixed left-4 top-4 z-[110] -translate-y-24 rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-elevated transition-transform duration-200 focus:translate-y-0 motion-reduce:transition-none"
        >
          {t('common.skipToContent')}
        </a>

        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-surface md:block md:w-20',
            sidebarCollapsed ? 'lg:w-20' : 'lg:w-[17rem]',
          )}
        >
          <SidebarContent collapsed={sidebarCollapsed} />
          <Button
            variant="secondary"
            size="icon"
            className="absolute -right-4 top-24 hidden h-11 w-11 rounded-full shadow-card lg:inline-flex"
            aria-label={t(sidebarCollapsed ? 'common.expandSidebar' : 'common.collapseSidebar')}
            aria-expanded={!sidebarCollapsed}
            onClick={toggleSidebar}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </aside>

        <div className={cn('min-w-0 md:pl-20', sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-[17rem]')}>
          <header className="glass sticky top-0 z-30 flex h-16 min-w-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6 md:h-20 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <div className="md:hidden">
                <Logo compact />
              </div>
              <div className="min-w-0 md:hidden">
                <p className="truncate text-sm font-semibold text-content">{pageTitle}</p>
                <p className="truncate text-[11px] text-content-muted">{t('common.workspace')}</p>
              </div>
              <div className="hidden min-w-0 items-center gap-2 text-sm md:flex">
                <span className="font-semibold text-content">{t('common.appName')}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-content-subtle" aria-hidden="true" />
                <span className="truncate text-content-muted">{pageTitle}</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <PreferenceControls compact />
              <Button
                variant="ghost"
                size="icon"
                className="hidden text-content-muted sm:inline-flex"
                aria-label={t('common.search')}
                title={t('common.search')}
                onClick={() => navigate('/transactions')}
              >
                <Search className="h-[18px] w-[18px]" aria-hidden="true" />
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="hidden md:inline-flex"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setQuickAddOpen(true)}
              >
                {t('common.quickAdd')}
              </Button>
              <ThemeToggle compact className="hidden md:inline-flex" onChange={handleThemeChange} />
              <DebtNotifications />
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="ml-1 hidden h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-brand-700 ring-2 ring-surface transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-95 sm:flex dark:text-brand-200 motion-reduce:transform-none"
                aria-label={t('auth.openProfile')}
                title={user?.displayName ?? t('common.profile')}
              >
                {user?.displayName.slice(0, 2).toUpperCase() ?? t('common.profileInitials')}
              </button>
              <Button
                variant="ghost"
                size="icon"
                className="text-content-muted md:hidden"
                aria-label={t('common.openMenu')}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-navigation"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>
          </header>

          <main
            id="main-content"
            tabIndex={-1}
            className="min-h-[calc(100vh-4rem)] min-w-0 pb-32 outline-none md:min-h-[calc(100vh-5rem)] md:pb-10"
          >
            <InstallPromptBanner />
            <AnimatePresence initial={false} mode="sync">
              <motion.div
                key={location.pathname}
                data-page-transition
                className="min-w-0"
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? {} : { opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              >
                <Outlet />
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <MobileBottomNavigation
          menuOpen={mobileMenuOpen}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onOpenQuickAdd={() => setQuickAddOpen(true)}
        />

        <Suspense fallback={null}>
          <ShellOverlays
            menuOpen={mobileMenuOpen}
            quickAddOpen={quickAddOpen}
            onCloseMenu={() => setMobileMenuOpen(false)}
            onCloseQuickAdd={() => setQuickAddOpen(false)}
          />
        </Suspense>
      </div>
    </MotionConfig>
  );
}
