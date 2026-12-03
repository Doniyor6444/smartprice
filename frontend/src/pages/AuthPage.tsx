/**
 * Sign-in / sign-up (FRONTEND_GUIDE §3.1–3.2).
 * Desktop: one card split by a diagonal teal panel with the brand robot; switching between
 * "Kirish" and "Ro'yxatdan o'tish" slides the panel to the other side and reveals the other form.
 * Phone: the panel becomes a header and the two forms are tabs.
 *
 * Accounts are created by the first Google sign-in, so "sign up" = choose the account type first,
 * then confirm with Google; the choice is sent to POST /me/onboarding right after the sign-in.
 * A user who signed in but has not chosen yet (status "onboarding") lands on the same form.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, ArrowRight, FlaskConical, Info, LogOut } from 'lucide-react';
import { ApiFailure, GOOGLE_CLIENT_ID, type OnboardingInput } from '@/api';
import { AccountTypeForm, EMPTY_DRAFT, validateDraft, type AccountDraft, type DraftErrors } from '@/components/auth/AccountTypeForm';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { ChatBackdrop } from '@/components/brand/ChatBackdrop';
import { RobotAuth } from '@/components/brand/RobotAuth';
import { RobotIntro } from '@/components/brand/RobotIntro';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Controls';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { cn } from '@/utils/cn';
import { readString, writeString } from '@/utils/storage';

type Mode = 'signin' | 'signup';

const DEV_KEY: string = import.meta.env.VITE_DEV_LOGIN_KEY ?? '';
const DEV_EMAIL_KEY = 'smp.devEmail';

/** Brand teal = the "AI" badge of the logo, a shade darker for contrast with white text. */
const PANEL_BG = 'linear-gradient(140deg, #26a0a8 0%, #1c7f86 48%, #135f65 100%)';

export function AuthPage() {
  const { t } = useLanguage();
  const auth = useAuth();
  const { apiMode } = useLayout();
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [mode, setMode] = useState<Mode>(auth.status === 'onboarding' ? 'signup' : 'signin');
  const [draft, setDraft] = useState<AccountDraft>(EMPTY_DRAFT);
  const [draftErrors, setDraftErrors] = useState<DraftErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Account type chosen before the Google step; sent as soon as the sign-in finishes. */
  const pending = useRef<OnboardingInput | null>(null);

  const showDevLogin = apiMode === 'live' && !GOOGLE_CLIENT_ID;
  const onboarding = auth.status === 'onboarding';

  useEffect(() => {
    if (onboarding) setMode('signup');
  }, [onboarding]);

  const describe = useCallback((e: unknown) => (e instanceof ApiFailure ? e.message : e instanceof TypeError ? t.toast.network : t.toast.error), [t]);

  // Signed in through the sign-up side: finish the registration with the chosen account type.
  useEffect(() => {
    if (!onboarding || !pending.current) return;
    const input = pending.current;
    pending.current = null;
    setBusy(true);
    auth
      .onboard(input)
      .catch((e) => setError(describe(e)))
      .finally(() => setBusy(false));
  }, [auth, describe, onboarding]);

  const switchMode = (next: Mode) => {
    setError(null);
    setDraftErrors({});
    setMode(next);
  };

  /** Validates the account type form when signing up; null = keep going. */
  const prepare = (): boolean => {
    if (mode !== 'signup') {
      pending.current = null;
      return true;
    }
    const { input, errors } = validateDraft(draft, t);
    setDraftErrors(errors);
    if (!input) return false;
    pending.current = input;
    return true;
  };

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      pending.current = null;
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = useCallback(
    (idToken: string) => {
      if (!prepare()) return;
      run(() => auth.signInWithGoogle(idToken));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auth, draft, mode],
  );

  const onDevLogin = (email: string, key: string) => {
    if (!prepare()) return;
    writeString(DEV_EMAIL_KEY, email);
    run(() => auth.devLogin(email, key));
  };

  const onFinishOnboarding = () => {
    const { input, errors } = validateDraft(draft, t);
    setDraftErrors(errors);
    if (input) run(() => auth.onboard(input));
  };

  if (auth.status === 'ready') return <Navigate to={from} replace />;

  const alert = (error || auth.blocked) && (
    <div role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
      <AlertCircle size={16} className="mt-px shrink-0" aria-hidden />
      <span>{error ?? t.auth.blocked}</span>
    </div>
  );

  const signInForm = (
    <FormShell title={t.auth.signInTitle} sub={t.auth.signInSub}>
      {alert}
      <GoogleButton label={t.auth.google} onCredential={onGoogle} busy={busy} />
      {showDevLogin && <DevLogin onSubmit={onDevLogin} busy={busy} />}
      <p className="text-center text-[11.5px] text-subtle">{t.auth.terms}</p>
    </FormShell>
  );

  const signUpForm = onboarding ? (
    <FormShell title={t.auth.onboardingTitle} sub={auth.user ? t.auth.continueAs(auth.user.email) : t.auth.onboardingSub}>
      {alert}
      <AccountTypeForm draft={draft} onChange={setDraft} errors={draftErrors} />
      <Button size="lg" className="w-full !rounded-full !bg-[#1c7f86] !text-white hover:!bg-[#176a70]" loading={busy} onClick={onFinishOnboarding}>
        {t.auth.finish}
      </Button>
      <button type="button" onClick={() => auth.logout()} className="mx-auto flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <LogOut size={14} aria-hidden />
        {t.auth.otherAccount}
      </button>
    </FormShell>
  ) : (
    <FormShell title={t.auth.signUpTitle} sub={t.auth.signUpSub}>
      {alert}
      <AccountTypeForm draft={draft} onChange={setDraft} errors={draftErrors} />
      <GoogleButton label={t.auth.googleSignUp} onCredential={onGoogle} busy={busy} />
      {showDevLogin && <DevLogin onSubmit={onDevLogin} busy={busy} />}
    </FormShell>
  );

  return (
    <div className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-8">
      <ChatBackdrop />

      {auth.status === 'loading' ? (
        <AuthSplash text={t.auth.checking} />
      ) : auth.status === 'error' ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-muted">{t.auth.unreachable}</p>
          <Button variant="outline" onClick={auth.retry}>
            {t.common.retry}
          </Button>
        </div>
      ) : isDesktop ? (
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="relative h-[min(680px,calc(100dvh-4rem))] min-h-[560px] w-full max-w-[1000px] overflow-hidden rounded-[28px] border border-[#1c7f86]/25 bg-surface shadow-[0_40px_100px_-30px_rgb(19_95_101/0.45),0_0_0_6px_rgb(34_147_155/0.06)]"
        >
          {/* forms: sign-in on the right, sign-up on the left; the panel covers the other one */}
          <Half side="right" visible={mode === 'signin'}>
            {signInForm}
          </Half>
          <Half side="left" visible={mode === 'signup'}>
            {signUpForm}
          </Half>
          <SlidingPanel mode={mode} onboarding={onboarding} onSwitch={switchMode} />
        </motion.div>
      ) : (
        <PhoneCard mode={mode} onboarding={onboarding} onSwitch={switchMode}>
          {mode === 'signin' ? signInForm : signUpForm}
        </PhoneCard>
      )}
    </div>
  );
}

// ---------- pieces ----------

function FormShell({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-[360px] space-y-4">
      <div>
        <h1 className="text-[26px] leading-tight font-bold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-[13.5px] text-muted">{sub}</p>
      </div>
      {children}
    </div>
  );
}

function Half({ side, visible, children }: { side: 'left' | 'right'; visible: boolean; children: ReactNode }) {
  return (
    <motion.section
      aria-hidden={!visible}
      inert={!visible}
      initial={false}
      animate={{ opacity: visible ? 1 : 0, x: visible ? 0 : side === 'left' ? 40 : -40 }}
      transition={{ duration: 0.45, delay: visible ? 0.25 : 0, ease: [0.22, 1, 0.36, 1] }}
      className={cn('scroll-thin absolute inset-y-0 flex w-1/2 overflow-y-auto px-10 py-8', side === 'left' ? 'left-0 pr-14' : 'right-0 pl-14')}
    >
      <div className="m-auto w-full max-w-[360px]">{children}</div>
    </motion.section>
  );
}

/**
 * The teal panel. 56% wide with a diagonal edge; slides across the card when the mode changes
 * (translate 0 → 78.6% puts its right edge on the card's right edge).
 */
function SlidingPanel({ mode, onboarding, onSwitch }: { mode: Mode; onboarding: boolean; onSwitch: (m: Mode) => void }) {
  const { t } = useLanguage();
  const left = mode === 'signin';
  return (
    <motion.div
      className="pointer-events-none absolute inset-y-0 left-0 z-10 w-[56%] drop-shadow-[0_0_22px_rgb(34_147_155/0.45)]"
      initial={false}
      animate={{ x: left ? '0%' : '78.6%' }}
      transition={{ type: 'spring', stiffness: 70, damping: 17, mass: 0.9 }}
    >
      <motion.div
        className="pointer-events-auto relative h-full overflow-hidden text-white"
        style={{ background: PANEL_BG }}
        initial={false}
        animate={{ clipPath: left ? 'polygon(0% 0%, 100% 0%, 80% 100%, 0% 100%)' : 'polygon(20% 0%, 100% 0%, 100% 100%, 0% 100%)' }}
        transition={{ duration: 0.7, ease: [0.65, 0, 0.35, 1] }}
      >
        <PanelDecor />
        <div className={cn('relative flex h-full flex-col justify-center py-10 transition-[padding] duration-700', left ? 'pr-[21%] pl-11' : 'pr-11 pl-[21%]')}>
          <PanelWordmark />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={mode} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: 0.25 }}>
              <RobotAuth mode={onboarding ? 'signup' : mode} className="-ml-2 w-full max-w-[400px]" />
            </motion.div>
          </AnimatePresence>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={left ? 'in' : 'up'}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              className="mt-4"
            >
              <h2 className="text-[34px] leading-none font-extrabold tracking-tight">{left ? t.auth.welcome : t.auth.haveAccount}</h2>
              <p className="mt-3 max-w-[300px] text-[14.5px] leading-relaxed text-white/85">{left ? t.auth.welcomeText : t.auth.haveAccountText}</p>
              {!onboarding && (
                <div className="mt-6">
                  <p className="mb-2 text-[13px] font-medium text-white/75">{left ? t.auth.newHere : ''}</p>
                  <button
                    type="button"
                    onClick={() => onSwitch(left ? 'signup' : 'signin')}
                    className="group inline-flex h-11 items-center gap-2 rounded-full border border-white/70 px-6 text-sm font-semibold text-white transition-[background-color,color] hover:bg-white hover:text-[#1c7f86]"
                  >
                    {!left && <ArrowLeft size={16} className="transition-transform group-hover:-translate-x-0.5" aria-hidden />}
                    {left ? t.auth.toSignUp : t.auth.toSignIn}
                    {left && <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden />}
                  </button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          <p className="mt-auto pt-6 text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">{t.auth.tagline}</p>
        </div>
      </motion.div>
    </motion.div>
  );
}

/** "Smart Price AI" in white for the teal panel (the PNG wordmark is teal and would disappear here). */
function PanelWordmark() {
  return (
    <p className="mb-5 flex items-center gap-1.5 font-[Fredoka,Inter,sans-serif] text-[22px] font-semibold tracking-tight select-none" aria-label="Smart Price AI">
      Smart Price
      <span className="rounded-md bg-white px-1.5 text-[17px] leading-[1.35] text-[#1c7f86]">AI</span>
    </p>
  );
}

/** Quiet hexagon grid + soft light on the panel (same geometry as the app backdrop). */
function PanelDecor() {
  return (
    <>
      <div
        className="absolute inset-0 opacity-[0.14]"
        style={{ background: '#fff', mask: "url('/bg-hex.svg') 0 0 / 48.497px 84px repeat", WebkitMask: "url('/bg-hex.svg') 0 0 / 48.497px 84px repeat" }}
        aria-hidden
      />
      <div className="absolute -top-32 -left-24 size-[420px] rounded-full bg-white/10 blur-3xl" aria-hidden />
      <div className="absolute -right-24 -bottom-40 size-[380px] rounded-full bg-[#0b4c51]/50 blur-3xl" aria-hidden />
    </>
  );
}

function PhoneCard({ mode, onboarding, onSwitch, children }: { mode: Mode; onboarding: boolean; onSwitch: (m: Mode) => void; children: ReactNode }) {
  const { t } = useLanguage();
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45 }}
      className="w-full max-w-[440px] overflow-hidden rounded-[26px] border border-[#1c7f86]/25 bg-surface shadow-[0_30px_80px_-30px_rgb(19_95_101/0.45)]"
    >
      <div className="relative overflow-hidden px-6 pt-6 pb-12 text-white" style={{ background: PANEL_BG, clipPath: 'polygon(0 0, 100% 0, 100% 82%, 0 100%)' }}>
        <PanelDecor />
        <div className="relative">
          <RobotAuth key={mode} mode={onboarding ? 'signup' : mode} className="mx-auto w-full max-w-[300px]" />
          <div className="mt-3 text-center">
            <h2 className="text-[24px] leading-tight font-extrabold">{t.auth.welcome}</h2>
            <p className="mt-1 text-[13px] leading-snug text-white/85">{t.auth.welcomeText}</p>
          </div>
        </div>
      </div>
      {!onboarding && (
        <div className="mx-6 -mt-4 mb-2 grid grid-cols-2 rounded-full bg-surface-2 p-1 text-[13px] font-semibold" role="tablist">
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              role="tab"
              type="button"
              aria-selected={mode === m}
              onClick={() => onSwitch(m)}
              className={cn('h-9 rounded-full transition-colors', mode === m ? 'bg-[#1c7f86] text-white shadow' : 'text-muted')}
            >
              {m === 'signin' ? t.auth.signIn : t.auth.signUp}
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-center px-6 pt-4 pb-7">{children}</div>
    </motion.div>
  );
}

/** Test-server sign-in (POST /auth/dev-login) while the Google client id is not configured. */
function DevLogin({ onSubmit, busy }: { onSubmit: (email: string, key: string) => void; busy: boolean }) {
  const { t } = useLanguage();
  const [email, setEmail] = useState(() => readString(DEV_EMAIL_KEY) ?? '');
  const [key, setKey] = useState(DEV_KEY);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim() && key.trim()) onSubmit(email.trim(), key.trim());
  };
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 rounded-xl bg-[#1c7f86]/8 px-3 py-2 text-[12px] leading-snug text-muted">
        <Info size={14} className="mt-px shrink-0 text-[#1c7f86] dark:text-[#5fd3da]" aria-hidden />
        {t.auth.googleMissing}
      </p>
      <div className="flex items-center gap-3 text-[11px] font-semibold tracking-wider text-subtle uppercase">
        <span className="h-px flex-1 bg-line" />
        {t.auth.or}
        <span className="h-px flex-1 bg-line" />
      </div>
      <form onSubmit={submit} className="space-y-2.5 rounded-2xl border border-dashed border-line-strong p-3">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-muted">
          <FlaskConical size={14} aria-hidden />
          {t.auth.devTitle}
        </p>
        <Field label={t.auth.devEmail}>
          <input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        {!DEV_KEY && (
          <Field label={t.auth.devKey}>
            <input className={inputClass} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required />
          </Field>
        )}
        <Button type="submit" className="w-full !rounded-full !bg-[#1c7f86] !text-white hover:!bg-[#176a70]" loading={busy}>
          {t.auth.devSubmit}
        </Button>
      </form>
    </div>
  );
}

export function AuthSplash({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-4" role="status">
      <RobotIntro size={150} />
      <p className="text-sm text-muted">{text}</p>
    </div>
  );
}
