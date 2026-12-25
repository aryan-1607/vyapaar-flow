import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { Spinner } from '../components/Spinner';
import { can } from '../utils/permissions';

export function getOnboardingRedirect(user) {
  if (!user) return null;
  // F3: Soft email verification gate — only force redirect when server requires verification.
  // Otherwise users can enter onboarding/dashboard immediately with a persistent reminder banner.
  if ((user.emailVerificationRequired || (['owner', 'admin'].includes(user.role) && !user.onboardingCompleted)) && !user.emailVerified) {
    return '/onboarding/verify-email';
  }
  if (['owner', 'admin'].includes(user.role) && !user.onboardingCompleted) {
    return '/onboarding/organization';
  }
  return null;
}

export function ProtectedRoute() {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner fullScreen />;
  if (!isAuthenticated) {
    // Logged-out visitors (including after logout) land on the landing page
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  const onboardingPath = getOnboardingRedirect(user);
  if (onboardingPath) {
    return <Navigate to={onboardingPath} replace />;
  }

  return <Outlet />;
}

export function OnboardingRoute() {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner fullScreen />;
  if (!isAuthenticated) return <Navigate to="/" replace />;

  const isVerifyPage = location.pathname.startsWith('/onboarding/verify-email');
  if (!user.emailVerified && !isVerifyPage && (user.emailVerificationRequired || (['owner', 'admin'].includes(user.role) && !user.onboardingCompleted))) {
    return <Navigate to="/onboarding/verify-email" replace />;
  }

  const canConfigureOrg = ['owner', 'admin'].includes(user.role);
  if (!isVerifyPage && !canConfigureOrg) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

export function RoleRoute({ roles, action }) {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) return <Spinner fullScreen />;
  if (!isAuthenticated) return <Navigate to="/" replace />;

  const allowedByRole = roles ? roles.includes(user?.role) : true;
  const allowedByAction = action ? can(user?.role, action) : true;

  if (!allowedByRole || !allowedByAction) {
    return <Navigate to="/403" replace />;
  }
  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) return <Spinner fullScreen />;
  if (isAuthenticated) {
    return <Navigate to={getOnboardingRedirect(user) || '/dashboard'} replace />;
  }
  return <Outlet />;
}
