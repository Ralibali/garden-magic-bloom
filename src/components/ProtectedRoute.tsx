import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { safeAppReturnPath } from '@/lib/authReturn';

export default function ProtectedRoute({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const { loading, isAuthenticated } = useAuth();
  const { pathname, search, hash } = useLocation();
  if (loading) return <>{fallback}</>;
  if (isAuthenticated) return <>{children}</>;
  const params = new URLSearchParams({ mode: 'login', return: safeAppReturnPath(pathname + search + hash) });
  return <Navigate replace to={`/login?${params.toString()}`} />;
}
