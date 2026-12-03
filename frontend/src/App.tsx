import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router-dom';
import type { ApiMode } from '@/api';
import { AppShell } from '@/components/layout/AppShell';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { HistoryProvider } from '@/contexts/HistoryContext';
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext';
import { LayoutProvider } from '@/contexts/LayoutContext';
import { PreferencesProvider } from '@/contexts/PreferencesContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AuthPage, AuthSplash } from '@/pages/AuthPage';
import { ChatPage } from '@/pages/ChatPage';
import { HomePage } from '@/pages/HomePage';
import { NotFoundPage } from '@/pages/NotFoundPage';

// Market and report screens are loaded on demand: most visits start in the chat.
const MarketPage = lazy(() => import('@/pages/MarketPage').then((m) => ({ default: m.MarketPage })));
const ReportPage = lazy(() => import('@/pages/ReportPage').then((m) => ({ default: m.ReportPage })));
const ComparePage = lazy(() => import('@/pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const MonitoringPage = lazy(() => import('@/pages/MonitoringPage').then((m) => ({ default: m.MonitoringPage })));
const MonitoringProductPage = lazy(() => import('@/pages/MonitoringProductPage').then((m) => ({ default: m.MonitoringProductPage })));
// The admin panel is a separate bundle: regular users never download it.
const admin = () => import('@/pages/admin/AdminRoot');
const adminPage = <K extends keyof Awaited<ReturnType<typeof admin>>>(name: K) => {
  const Component = lazy(() => admin().then((m) => ({ default: m[name] as React.ComponentType })));
  return <Suspense fallback={<div className="min-h-dvh" />}><Component /></Suspense>;
};
const page = (node: React.ReactNode) => <Suspense fallback={<div className="flex-1" />}>{node}</Suspense>;

/**
 * The app needs a signed-in user with a chosen account type (FRONTEND_GUIDE §3.1–3.2).
 * Anyone else goes to /login and comes back to the same page afterwards.
 */
function RequireUser() {
  const { status } = useAuth();
  const location = useLocation();
  const { t } = useLanguage();
  if (status === 'loading')
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <AuthSplash text={t.auth.checking} />
      </div>
    );
  if (status !== 'ready') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <AppShell />;
}

/** Routes from FRONTEND_GUIDE §2–3. */
const router = createBrowserRouter([
  { path: '/login', element: <AuthPage /> },
  {
    path: '/admin',
    element: adminPage('AdminRoot'),
    children: [
      { path: 'login', element: adminPage('AdminLogin') },
      {
        element: adminPage('AdminLayout'),
        children: [
          { index: true, element: adminPage('AdminOverview') },
          { path: 'users', element: adminPage('AdminUsers') },
          { path: 'organizations', element: adminPage('AdminOrganizations') },
          { path: 'registry', element: adminPage('AdminRegistry') },
          { path: 'regulator', element: <Navigate to="/admin" replace /> },
          { path: 'regulator/alerts', element: adminPage('AdminAlerts') },
          { path: 'regulator/monopolists', element: adminPage('AdminMonopolists') },
          { path: 'regulator/monopolists/:id', element: adminPage('AdminMonopolist') },
          { path: 'regulator/products/:id', element: adminPage('AdminProduct') },
          { path: 'catalog', element: adminPage('AdminCatalog') },
          { path: 'catalog/:categoryId', element: adminPage('AdminCatalogCategory') },
          { path: 'market', element: adminPage('AdminMarket') },
          { path: 'market/products/:id', element: adminPage('AdminMarketProduct') },
          { path: '*', element: <Navigate to="/admin" replace /> },
        ],
      },
    ],
  },
  {
    element: <RequireUser />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/p/:id', element: <ChatPage /> },
      { path: '/p/:id/market', element: page(<MarketPage />) },
      { path: '/p/:id/report', element: page(<ReportPage />) },
      { path: '/p/:id/compare', element: page(<ComparePage />) },
      { path: '/monitoring', element: page(<MonitoringPage />) },
      { path: '/monitoring/:id', element: page(<MonitoringProductPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export function App({ apiMode }: { apiMode: ApiMode }) {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <PreferencesProvider>
          <ToastProvider>
            <AuthProvider>
              <HistoryProvider>
                <LayoutProvider apiMode={apiMode}>
                  <RouterProvider router={router} />
                </LayoutProvider>
              </HistoryProvider>
            </AuthProvider>
          </ToastProvider>
        </PreferencesProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
