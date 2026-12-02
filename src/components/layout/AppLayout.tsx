import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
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
import type { ThemePreference } from '@/types';
import { DebtNotifications } from '@/features/debts/DebtNotifications';
import { BusinessLedgerMigrationDialog } from '@/features/business/BusinessLedgerMigrationDialog';
import { InstallPromptBanner } from './InstallPromptBanner';
import {
  mobilePrimaryNavigation,
  navigation,
  navigationGroups,
  type NavigationItem,
} from './navigation';

const ShellOverlays = lazy(() => import('./ShellOverlays'));

const showDesignSystem = import.meta.env.DEV;

function SidebarLink({
  to,
  label,
  icon: Icon,
  end,
  collapsed,
}: {
  to: string;
  label: string;
  icon: NavigationItem['icon'];
  end: boolean;
  collapsed: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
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
        <div className="space-y-5">
          {navigationGroups.map((group, index) => (
            <div
              key={group.labelKey}
              className={cn(index > 0 && 'border-t border-line-subtle pt-4 lg:border-0 lg:pt-0')}
            >
              {!collapsed && (
                <p className="mb-2 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-content-subtle lg:block">
                  {t(group.labelKey)}
                </p>
              )}
              <nav className="space-y-1.5" aria-label={t(group.labelKey)}>
                {group.items.map(({ to, labelKey, icon, end }) => (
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
          ))}
        </div>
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
        {showDesignSystem && (
          <SidebarLink
            to="/design-system"
            label={t('navigation.designSystem')}
            icon={SwatchBook}
            end={false}
            collapsed={collapsed}
          />
        )}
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

const bottomBarItemClass =
  'flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-colors duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transform-none motion-reduce:transition-none';

function MobileBottomNavigation({
  menuOpen,
  moreActive,
  onOpenMenu,
  onOpenQuickAdd,
}: {
  menuOpen: boolean;
  moreActive: boolean;
  onOpenMenu: () => void;
  onOpenQuickAdd: () => void;
}) {
  const { t } = useTranslation();
  const bottomLabel = (to: string, labelKey: string) =>
    to === '/debts' ? t('navigation.debtsShort') : t(labelKey);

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
          {mobilePrimaryNavigation.slice(0, 2).map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={t(labelKey)}
              className={({ isActive }) =>
                cn(
                  bottomBarItemClass,
                  isActive
                    ? 'text-brand-700 dark:text-brand-300'
                    : 'text-content-muted hover:text-content',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                  <span className="w-full truncate text-center leading-tight">
                    {bottomLabel(to, labelKey)}
                  </span>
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

          {mobilePrimaryNavigation.slice(2).map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={t(labelKey)}
              className={({ isActive }) =>
                cn(
                  bottomBarItemClass,
                  isActive
                    ? 'text-brand-700 dark:text-brand-300'
                    : 'text-content-muted hover:text-content',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                  <span className="w-full truncate text-center leading-tight">
                    {bottomLabel(to, labelKey)}
                  </span>
                </>
              )}
            </NavLink>
          ))}

          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={t('shell.more')}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            className={cn(
              bottomBarItemClass,
              moreActive || menuOpen
                ? 'text-brand-700 dark:text-brand-300'
                : 'text-content-muted hover:text-content',
            )}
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

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    // A route change counts as activity for the inactivity timer.
    useAuthStore.getState().touch(true);
  }, [location.key]);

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
  const moreActive =
    currentItem !== undefined &&
    !mobilePrimaryNavigation.some((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    );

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
          <header className="glass sticky top-0 z-30 flex h-16 w-full min-w-0 items-center gap-3 border-b border-line px-4 sm:px-6 md:h-20 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="shrink-0 md:hidden">
                <Logo compact />
              </div>
              <div className="min-w-0 flex-1 md:hidden">
                <p className="line-clamp-2 text-sm font-semibold leading-snug text-content">
                  {pageTitle}
                </p>
                <p className="break-words text-[11px] leading-snug text-content-muted">
                  {t('common.workspace')}
                </p>
              </div>
              <div className="hidden min-w-0 items-center gap-2 text-sm md:flex">
                <span className="font-semibold text-content">{t('common.appName')}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-content-subtle" aria-hidden="true" />
                <span className="truncate text-content-muted">{pageTitle}</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="hidden text-content-muted md:inline-flex"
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
                className="ml-1 hidden h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-brand-700 ring-2 ring-surface transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-95 md:flex dark:text-brand-200 motion-reduce:transform-none"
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
            <div key={location.pathname} className="page-enter min-w-0">
              <Outlet />
            </div>
          </main>
        </div>

        <MobileBottomNavigation
          menuOpen={mobileMenuOpen}
          moreActive={moreActive}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onOpenQuickAdd={() => setQuickAddOpen(true)}
        />

        <BusinessLedgerMigrationDialog />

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
