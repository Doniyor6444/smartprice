/** Entry of the lazily loaded /admin bundle: its own auth context around every admin route. */
import { Outlet } from 'react-router-dom';
import { AdminAuthProvider } from '@/contexts/AdminAuthContext';

export function AdminRoot() {
  return (
    <AdminAuthProvider>
      <Outlet />
    </AdminAuthProvider>
  );
}

export { AdminLogin } from './AdminLogin';
export { AdminLayout } from './AdminLayout';
export { AdminOrganizations, AdminRegistry, AdminUsers } from './AdminPeople';
export { AdminMarket, AdminMarketProduct } from './AdminMarket';
export { AdminCatalog, AdminCatalogCategory } from './AdminCatalog';
export { AdminAlerts, AdminMonopolist, AdminMonopolists, AdminOverview, AdminProduct } from './AdminRegulator';
