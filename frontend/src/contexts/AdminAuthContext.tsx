/**
 * Administrator session for /admin (ADMIN_API §1): email + password, own tokens.
 * Protected pages require user.role === 'admin'; anything else goes back to the admin sign-in.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { adminApi, adminTokens } from '@/api/admin';
import { ApiFailure, type User } from '@/api';

type Status = 'loading' | 'signedOut' | 'ready' | 'error';

interface AdminAuthValue {
  status: Status;
  admin: User | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
}

const AdminAuthContext = createContext<AdminAuthValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(() => (adminTokens.get() ? 'loading' : 'signedOut'));
  const [admin, setAdmin] = useState<User | null>(null);

  const check = useCallback(async () => {
    if (!adminTokens.get()) return setStatus('signedOut');
    setStatus('loading');
    try {
      const { user } = await adminApi.me();
      if (user.role !== 'admin') {
        adminTokens.clear();
        return setStatus('signedOut');
      }
      setAdmin(user);
      setStatus('ready');
    } catch (error) {
      if (error instanceof ApiFailure && (error.status === 401 || error.status === 403)) return setStatus('signedOut');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  useEffect(
    () =>
      adminTokens.subscribe(() => {
        setAdmin(null);
        setStatus('signedOut');
      }),
    [],
  );

  const login = useCallback(async (email: string, password: string) => {
    const { user } = await adminApi.login(email, password);
    if (user.role !== 'admin') {
      await adminApi.logout();
      throw new ApiFailure(403, { code: 'FORBIDDEN', message: "Bu hisob administrator emas" });
    }
    setAdmin(user);
    setStatus('ready');
  }, []);

  const logout = useCallback(async () => {
    await adminApi.logout();
    setAdmin(null);
    setStatus('signedOut');
  }, []);

  const value = useMemo(() => ({ status, admin, login, logout, retry: check }), [status, admin, login, logout, check]);
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth() {
  const value = useContext(AdminAuthContext);
  if (!value) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return value;
}
