import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { PageLoader } from '@/components/ui/PageLoader';
import { PublicOnlyRoute, RequireAuth } from './RouteGuards';

const AppLayout = lazy(() =>
  import('@/components/layout/AppLayout').then((module) => ({ default: module.AppLayout })),
);
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const AuthPage = lazy(() => import('@/features/auth/AuthPage'));
const TransactionsHubPage = lazy(() => import('@/features/transactions/TransactionsHubPage'));
const WalletsPage = lazy(() => import('@/features/wallets/WalletsPage'));
const PlanningPage = lazy(() => import('@/features/planning/PlanningPage'));
const DebtsPage = lazy(() => import('@/features/debts/DebtsPage'));
const BusinessPage = lazy(() => import('@/features/business/BusinessPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const AboutPage = lazy(() => import('@/features/settings/AboutPage'));
const DesignSystemPage = import.meta.env.DEV
  ? lazy(() => import('@/features/design-system/DesignSystemPage'))
  : null;
const NotFoundPage = lazy(() => import('@/app/NotFoundPage'));

function withSuspense(element: ReactNode) {
  return <Suspense fallback={<PageLoader />}>{element}</Suspense>;
}

const router = createBrowserRouter(
  [
    {
      path: '/auth',
      element: <PublicOnlyRoute>{withSuspense(<AuthPage />)}</PublicOnlyRoute>,
    },
    {
      path: '/',
      element: <RequireAuth>{withSuspense(<AppLayout />)}</RequireAuth>,
      children: [
        { index: true, element: withSuspense(<DashboardPage />) },
        { path: 'transactions', element: withSuspense(<TransactionsHubPage />) },
        { path: 'wallets', element: withSuspense(<WalletsPage />) },
        { path: 'planning', element: withSuspense(<PlanningPage />) },
        { path: 'debts', element: withSuspense(<DebtsPage />) },
        { path: 'business', element: withSuspense(<BusinessPage />) },
        { path: 'reports', element: withSuspense(<ReportsPage />) },
        { path: 'settings', element: withSuspense(<SettingsPage />) },
        { path: 'settings/about', element: withSuspense(<AboutPage />) },
        // Legacy URLs keep working by redirecting to the merged pages.
        { path: 'categories', element: <Navigate to="/transactions?tab=categories" replace /> },
        { path: 'recurring', element: <Navigate to="/transactions?tab=recurring" replace /> },
        { path: 'budgets', element: <Navigate to="/planning?tab=budgets" replace /> },
        { path: 'savings', element: <Navigate to="/planning?tab=savings" replace /> },
        { path: 'data', element: <Navigate to="/settings?tab=data" replace /> },
        { path: 'settings/currencies', element: <Navigate to="/settings?tab=currency" replace /> },
        ...(DesignSystemPage
          ? [{ path: 'design-system', element: withSuspense(<DesignSystemPage />) }]
          : [{ path: 'design-system', element: <Navigate to="/" replace /> }]),
        { path: '404', element: <Navigate to="/" replace /> },
        { path: '*', element: withSuspense(<NotFoundPage />) },
      ],
    },
  ],
  {
    future: {
      v7_relativeSplatPath: true,
    },
  },
);

export default function AppRouter() {
  return <RouterProvider router={router} future={{ v7_startTransition: true }} />;
}
