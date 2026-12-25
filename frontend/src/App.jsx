import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { getOnboardingRedirect, OnboardingRoute, ProtectedRoute, PublicOnlyRoute, RoleRoute } from './auth/guards';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Spinner } from './components/Spinner';
import { AuthLayout } from './layouts/AuthLayout';
import { AppLayout } from './layouts/AppLayout';
import { OnboardingLayout } from './layouts/OnboardingLayout';

// Eager core auth pages
import { AuthPage } from './pages/auth/AuthPage';
import { OAuthCallback } from './pages/auth/OAuthCallback';
import { ForgotPassword } from './pages/auth/ForgotPassword';
import { ResetPassword } from './pages/auth/ResetPassword';
import { AcceptInvite } from './pages/auth/AcceptInvite';

// F20: Route-level lazy loading keeps initial production chunk well under 500 KB
const Landing = lazy(() => import('./pages/landing/Landing').then((m) => ({ default: m.Landing })));
const VerifyEmail = lazy(() => import('./pages/onboarding/VerifyEmail').then((m) => ({ default: m.VerifyEmail })));
const OrganizationSetup = lazy(() => import('./pages/onboarding/OrganizationSetup').then((m) => ({ default: m.OrganizationSetup })));
const InventoryType = lazy(() => import('./pages/onboarding/InventoryType').then((m) => ({ default: m.InventoryType })));
const Profile = lazy(() => import('./pages/profile/Profile').then((m) => ({ default: m.Profile })));
const Dashboard = lazy(() => import('./pages/dashboard/Dashboard').then((m) => ({ default: m.Dashboard })));
const ProductsList = lazy(() => import('./pages/products/ProductsList').then((m) => ({ default: m.ProductsList })));
const ProductForm = lazy(() => import('./pages/products/ProductForm').then((m) => ({ default: m.ProductForm })));
const ProductDetail = lazy(() => import('./pages/products/ProductDetail').then((m) => ({ default: m.ProductDetail })));
const Inventory = lazy(() => import('./pages/inventory/Inventory').then((m) => ({ default: m.Inventory })));
const Movements = lazy(() => import('./pages/inventory/Movements').then((m) => ({ default: m.Movements })));
const LowStock = lazy(() => import('./pages/inventory/LowStock').then((m) => ({ default: m.LowStock })));
const CustomersList = lazy(() => import('./pages/customers/CustomersList').then((m) => ({ default: m.CustomersList })));
const CustomerDetail = lazy(() => import('./pages/customers/CustomerDetail').then((m) => ({ default: m.CustomerDetail })));
const OrdersList = lazy(() => import('./pages/orders/OrdersList').then((m) => ({ default: m.OrdersList })));
const OrderCreate = lazy(() => import('./pages/orders/OrderCreate').then((m) => ({ default: m.OrderCreate })));
const OrderDetail = lazy(() => import('./pages/orders/OrderDetail').then((m) => ({ default: m.OrderDetail })));
const Invoice = lazy(() => import('./pages/orders/Invoice').then((m) => ({ default: m.Invoice })));
const AiInsights = lazy(() => import('./pages/ai/AiInsights').then((m) => ({ default: m.AiInsights })));
const AiChat = lazy(() => import('./pages/ai/AiChat').then((m) => ({ default: m.AiChat })));
const AiDocuments = lazy(() => import('./pages/ai/AiDocuments').then((m) => ({ default: m.AiDocuments })));
const Team = lazy(() => import('./pages/team/Team').then((m) => ({ default: m.Team })));
const Forbidden = lazy(() => import('./pages/system/Forbidden').then((m) => ({ default: m.Forbidden })));
const NotFound = lazy(() => import('./pages/system/NotFound').then((m) => ({ default: m.NotFound })));

function HomeRoute() {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-[#FBF3E4] px-4 dark:bg-[#050E1C]"
        role="status"
        aria-live="polite"
        aria-label="Checking session"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="h-1 w-32 overflow-hidden rounded-full bg-[#050E1C]/10 dark:bg-[#FBF3E4]/15">
            <div className="animate-loading-bar h-full w-2/5 rounded-full bg-[#FF6F61]" />
          </div>
          <span className="sr-only">Loading VyaparFlow</span>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={getOnboardingRedirect(user) || '/dashboard'} replace />;
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FBF3E4] dark:bg-[#050E1C]" aria-busy="true" aria-label="Loading VyaparFlow" />
      }
    >
      <Landing />
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<Spinner fullScreen />}>
        <Routes>
          <Route path="/" element={<HomeRoute />} />

          {/* Public auth routes */}
          <Route element={<PublicOnlyRoute />}>
            {/* Shared layout route keeps AuthPage mounted across /login <-> /signup so the panel transition can play */}
            <Route element={<AuthPage />}>
              <Route path="/login" />
              <Route path="/signup" />
            </Route>
            <Route element={<AuthLayout />}>
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
            </Route>
          </Route>
          <Route element={<AuthLayout />}>
            <Route path="/accept-invite" element={<AcceptInvite />} />
          </Route>
          <Route path="/oauth/callback" element={<OAuthCallback />} />

          {/* Post-login onboarding routes */}
          <Route element={<OnboardingRoute />}>
            <Route element={<OnboardingLayout />}>
              <Route path="/onboarding" element={<Navigate to="/onboarding/verify-email" replace />} />
              <Route path="/onboarding/verify-email" element={<VerifyEmail />} />
              <Route path="/onboarding/verify-phone" element={<Navigate to="/onboarding/verify-email" replace />} />
              <Route path="/onboarding/organization" element={<OrganizationSetup />} />
              <Route path="/onboarding/inventory-type" element={<InventoryType />} />
            </Route>
          </Route>

          {/* Protected app routes */}
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />

              {/* Products: /new MUST come before /:id */}
              <Route path="/products" element={<ProductsList />} />
              <Route path="/products/new" element={<ProductForm />} />
              <Route path="/products/:id" element={<ProductDetail />} />
              <Route path="/products/:id/edit" element={<ProductForm />} />

              {/* Inventory */}
              <Route path="/inventory" element={<Inventory />} />
              <Route path="/inventory/movements" element={<Movements />} />
              <Route path="/inventory/low-stock" element={<LowStock />} />

              {/* Customers */}
              <Route path="/customers" element={<CustomersList />} />
              <Route path="/customers/:id" element={<CustomerDetail />} />

              {/* Orders: /new MUST come before /:id */}
              <Route path="/orders" element={<OrdersList />} />
              <Route path="/orders/new" element={<OrderCreate />} />
              <Route path="/orders/:id/invoice" element={<Invoice />} />
              <Route path="/orders/:id" element={<OrderDetail />} />

              {/* AI Insights & Assistant: owner, admin, manager */}
              <Route element={<RoleRoute roles={['owner', 'admin', 'manager']} />}>
                <Route path="/ai/insights" element={<AiInsights />} />
                <Route path="/ai/chat" element={<AiChat />} />
                <Route path="/ai/documents" element={<AiDocuments />} />
              </Route>

              {/* Team: owner & admin only */}
              <Route element={<RoleRoute roles={['owner', 'admin']} />}>
                <Route path="/team" element={<Team />} />
              </Route>

              <Route path="/profile" element={<Profile />} />
              <Route path="/settings" element={<Profile />} />
              <Route path="/403" element={<Forbidden />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
