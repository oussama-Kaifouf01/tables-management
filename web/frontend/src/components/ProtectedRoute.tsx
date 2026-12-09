import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useAppStore } from '@/lib/store/useAppStore';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireOnboarding?: boolean;
}

export default function ProtectedRoute({ children, requireOnboarding = true }: ProtectedRouteProps) {
  useUiLanguage()

  const { isAuthenticated, isLoading } = useAuth();
  const { onboardingCompleted } = useAppStore();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="text-gray-600">{translateUi("Loading...")}</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Already completed onboarding → redirect away from onboarding page
  if (location.pathname === '/onboarding' && onboardingCompleted) {
    return <Navigate to="/dashboard" replace />;
  }

  // Onboarding not done → redirect to onboarding (except when on the onboarding page itself)
  if (requireOnboarding && !onboardingCompleted && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}
