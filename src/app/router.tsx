import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { PageLoader } from '@/components/ui/PageLoader';
import { PublicOnlyRoute, RequireAuth } from './RouteGuards';

const AppLayout = lazy(() =>
  import('@/components/layout/AppLayout').then((module) => ({ default: module.AppLayout })),
);
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const AuthPage = lazy(() => import('@/features/auth/AuthPage'));
const TransactionsPage = lazy(() => import('@/features/transactions/TransactionsPage'));
const WalletsPage = lazy(() => import('@/features/wallets/WalletsPage'));
const CategoriesPage = lazy(() => import('@/features/categories/CategoriesPage'));
const RecurringPage = lazy(() => import('@/features/recurring/RecurringPage'));
const BudgetsPage = lazy(() => import('@/features/budgets/BudgetsPage'));
const SavingsPage = lazy(() => import('@/features/savings/SavingsPage'));
const DebtsPage = lazy(() => import('@/features/debts/DebtsPage'));
const BusinessPage = lazy(() => import('@/features/business/BusinessPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const DataPortabilityPage = lazy(() => import('@/features/data/DataPageRoute'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const ExchangeRatesPage = lazy(() => import('@/features/settings/ExchangeRatesPage'));
const AboutPage = lazy(() => import('@/features/settings/AboutPage'));
const DesignSystemPage = lazy(() => import('@/features/design-system/DesignSystemPage'));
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
        { path: 'transactions', element: withSuspense(<TransactionsPage />) },
        { path: 'wallets', element: withSuspense(<WalletsPage />) },
        { path: 'categories', element: withSuspense(<CategoriesPage />) },
        { path: 'recurring', element: withSuspense(<RecurringPage />) },
        { path: 'budgets', element: withSuspense(<BudgetsPage />) },
        { path: 'savings', element: withSuspense(<SavingsPage />) },
        { path: 'debts', element: withSuspense(<DebtsPage />) },
        { path: 'business', element: withSuspense(<BusinessPage />) },
        { path: 'reports', element: withSuspense(<ReportsPage />) },
        { path: 'data', element: withSuspense(<DataPortabilityPage />) },
        { path: 'settings', element: withSuspense(<SettingsPage />) },
        { path: 'settings/currencies', element: withSuspense(<ExchangeRatesPage />) },
        { path: 'settings/about', element: withSuspense(<AboutPage />) },
        { path: 'design-system', element: withSuspense(<DesignSystemPage />) },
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
