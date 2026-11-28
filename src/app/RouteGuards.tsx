import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { PageLoader } from '@/components/ui/PageLoader';
import { useAuthStore } from '@/store/authStore';
import { getInternalReturnPath } from '@/lib/navigation';

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuthStore((state) => state.status);
  const location = useLocation();

  if (status === 'loading') return <PageLoader />;
  if (status === 'anonymous') {
    return (
      <Navigate to="/auth" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }
  return children;
}

export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const status = useAuthStore((state) => state.status);
  const location = useLocation();
  const requestedPath = (location.state as { from?: string } | null)?.from;
  const from = getInternalReturnPath(requestedPath);

  if (status === 'loading') return <PageLoader />;
  if (status === 'authenticated') return <Navigate to={from} replace />;
  return children;
}
