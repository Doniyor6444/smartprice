/**
 * Who is signed in (FRONTEND_API §1, FRONTEND_GUIDE §3.1–3.2).
 *   loading    — checking the saved tokens with GET /auth/me
 *   signedOut  — no valid tokens: the sign-in screen
 *   onboarding — signed in, but the account type is not chosen yet (nothing else works until it is)
 *   ready      — the app
 *   error      — the backend could not be reached while checking; offer a retry
 * The HTTP layer reports expired/blocked sessions through userTokens; this context reacts to them.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiFailure, userTokens, type AuthResult, type OnboardingInput, type OrganizationPatch, type User } from '@/api';

export type AuthStatus = 'loading' | 'signedOut' | 'onboarding' | 'ready' | 'error';

interface AuthValue {
  status: AuthStatus;
  user: User | null;
  /** Start-screen texts from GET /auth/me. */
  greeting: string;
  examples: string[];
  /** Set when the backend answered USER_BLOCKED; the sign-in screen explains it. */
  blocked: boolean;
  signInWithGoogle: (idToken: string) => Promise<void>;
  devLogin: (email: string, key: string) => Promise<void>;
  onboard: (input: OnboardingInput) => Promise<void>;
  updateOrganization: (patch: OrganizationPatch) => Promise<void>;
  /** The opening conversation is over (finished or skipped): the start screen goes back to normal. */
  finishIntro: () => void;
  logout: () => Promise<void>;
  retry: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

const statusOf = (user: User): AuthStatus => (user.onboardingRequired ? 'onboarding' : 'ready');

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() => (userTokens.get() ? 'loading' : 'signedOut'));
  const [user, setUser] = useState<User | null>(null);
  const [greeting, setGreeting] = useState('');
  const [examples, setExamples] = useState<string[]>([]);
  const [blocked, setBlocked] = useState(false);

  const loadMe = useCallback(async () => {
    if (!userTokens.get()) return setStatus('signedOut');
    setStatus('loading');
    try {
      const me = await api().getMe();
      setUser(me.user);
      setGreeting(me.greeting);
      setExamples(me.examples);
      setStatus(statusOf(me.user));
    } catch (error) {
      // 401/403 are handled by the token signals below; anything else is "backend unreachable".
      if (error instanceof ApiFailure && (error.status === 401 || error.status === 403)) return;
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(
    () =>
      userTokens.subscribe((signal) => {
        if (signal === 'onboarding') return setStatus('onboarding');
        setUser(null);
        setBlocked(signal === 'blocked');
        setStatus('signedOut');
      }),
    [],
  );

  const afterSignIn = useCallback(
    async (result: AuthResult) => {
      setBlocked(false);
      setUser(result.user);
      if (result.user.onboardingRequired) return setStatus('onboarding');
      await loadMe();
    },
    [loadMe],
  );

  const signInWithGoogle = useCallback(async (idToken: string) => afterSignIn(await api().signInWithGoogle(idToken)), [afterSignIn]);
  const devLogin = useCallback(async (email: string, key: string) => afterSignIn(await api().devLogin(email, key)), [afterSignIn]);

  const onboard = useCallback(
    async (input: OnboardingInput) => {
      try {
        const { user: next } = await api().onboard(input);
        setUser(next);
      } catch (error) {
        // Already chosen on another device: just continue.
        if (!(error instanceof ApiFailure && error.code === 'ALREADY_ONBOARDED')) throw error;
      }
      await loadMe();
    },
    [loadMe],
  );

  const updateOrganization = useCallback(async (patch: OrganizationPatch) => {
    const organization = await api().updateOrganization(patch);
    setUser((u) => (u ? { ...u, organization } : u));
  }, []);

  const finishIntro = useCallback(() => setUser((u) => (u ? { ...u, introRequired: false } : u)), []);

  const logout = useCallback(async () => {
    await api().logout();
    setUser(null);
    setStatus('signedOut');
  }, []);

  const value = useMemo(
    () => ({ status, user, greeting, examples, blocked, signInWithGoogle, devLogin, onboard, updateOrganization, finishIntro, logout, retry: loadMe }),
    [status, user, greeting, examples, blocked, signInWithGoogle, devLogin, onboard, updateOrganization, finishIntro, logout, loadMe],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
