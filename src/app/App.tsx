// AuthProvider, CurrencyProvider, a data router (RouterProvider: the only router that runs `<Link viewTransition>`) and the routes inside the Layout: / (Discover), /dashboard (behind RequireAuth), /savings,
// /newsletter and /legal (public), plus /design, /dev/dashboard, /dev/newsletter and /dev/login in dev only.
import { useLayoutEffect } from 'react';
import { createBrowserRouter, createRoutesFromElements, Route, RouterProvider, useLocation } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthProvider';
import { DevLoginPage } from '../features/auth/DevLoginPage';
import { RequireAuth } from '../features/auth/RequireAuth';
import { CurrencyProvider } from '../features/dashboard/data/CurrencyContext';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { DevDashboardPage } from '../features/dashboard/DevDashboardPage';
import { DevRiskAdvice } from '../features/dashboard/DevRiskAdvice';
import { DiscoverPage } from '../features/discover/DiscoverPage';
import { LegalPage } from '../features/legal/LegalPage';
import { DevNewsletterPage } from '../features/newsletter/DevNewsletterPage';
import { NewsletterPage } from '../features/newsletter/NewsletterPage';
import { SavingsPage } from '../features/savings/SavingsPage';
import { DesignPage } from './DesignPage';
import { Layout } from './Layout';
import '../theme/transitions.css';

// a new page starts at the top; inside the view transition's DOM update, so the new snapshot is already scrolled
const ScrollToTop = () => {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
};

const Root = () => (
  <>
    <ScrollToTop />
    <Layout />
  </>
);

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<Root />}>
      <Route path="/" element={<DiscoverPage />} />
      <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
      <Route path="/savings" element={<SavingsPage />} />
      <Route path="/newsletter" element={<NewsletterPage />} />
      <Route path="/legal" element={<LegalPage />} />
      {import.meta.env.DEV && <Route path="/design" element={<DesignPage />} />}
      {import.meta.env.DEV && <Route path="/dev/dashboard" element={<DevRiskAdvice><DevDashboardPage /></DevRiskAdvice>} />}
      {import.meta.env.DEV && <Route path="/dev/newsletter" element={<DevNewsletterPage />} />}
      {import.meta.env.DEV && <Route path="/dev/login" element={<DevLoginPage />} />}
    </Route>,
  ),
);

export const App = () => (
  <AuthProvider>
    <CurrencyProvider>
      <RouterProvider router={router} />
    </CurrencyProvider>
  </AuthProvider>
);
