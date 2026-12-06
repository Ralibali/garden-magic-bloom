import { useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getStartAccount } from '@/lib/nativeStartPage';

export default function NativeStart({ loadingScreen }: { loadingScreen: ReactNode }) {
  const { user, loading } = useAuth();
  const [preferredAccount] = useState(() => navigator.onLine ? getStartAccount() : null);
  if (preferredAccount && loading) return <>{loadingScreen}</>;
  const openOverview = Boolean(preferredAccount && user?.id === preferredAccount);
  return <Navigate replace to={openOverview ? '/app' : '/faltdagbok'} />;
}
