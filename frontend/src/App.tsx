import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import type { ApiMode } from '@/api';
import { AppShell } from '@/components/layout/AppShell';
import { HistoryProvider } from '@/contexts/HistoryContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { LayoutProvider } from '@/contexts/LayoutContext';
import { PreferencesProvider } from '@/contexts/PreferencesContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { ChatPage } from '@/pages/ChatPage';
import { HomePage } from '@/pages/HomePage';
import { NotFoundPage } from '@/pages/NotFoundPage';

// Market and report screens are loaded on demand: most visits start in the chat.
const MarketPage = lazy(() => import('@/pages/MarketPage').then((m) => ({ default: m.MarketPage })));
const ReportPage = lazy(() => import('@/pages/ReportPage').then((m) => ({ default: m.ReportPage })));
const page = (node: React.ReactNode) => <Suspense fallback={<div className="flex-1" />}>{node}</Suspense>;

/** Routes from FRONTEND_GUIDE §2. No auth: the app opens straight into the assistant. */
const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/p/:id', element: <ChatPage /> },
      { path: '/p/:id/market', element: page(<MarketPage />) },
      { path: '/p/:id/report', element: page(<ReportPage />) },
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
            <HistoryProvider>
              <LayoutProvider apiMode={apiMode}>
                <RouterProvider router={router} />
              </LayoutProvider>
            </HistoryProvider>
          </ToastProvider>
        </PreferencesProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
