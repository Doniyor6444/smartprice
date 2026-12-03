/** Administrator sign-in (ADMIN_API §1): email + password; same brand look as the user sign-in. */
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { ApiFailure } from '@/api';
import { ChatBackdrop } from '@/components/brand/ChatBackdrop';
import { RobotHead } from '@/components/brand/RobotHead';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Controls';
import { useAdminAuth } from '@/contexts/AdminAuthContext';
import { useLanguage } from '@/contexts/LanguageContext';

export function AdminLogin() {
  const { t } = useLanguage();
  const { status, login } = useAdminAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/admin';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'ready') return <Navigate to={from} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : err instanceof TypeError ? t.toast.network : t.toast.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden px-4 py-8">
      <ChatBackdrop />
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="w-full max-w-[420px] overflow-hidden rounded-[26px] border border-[#1c7f86]/25 bg-surface shadow-[0_30px_80px_-30px_rgb(19_95_101/0.45)]"
      >
        <div
          className="flex items-center gap-3 px-6 pt-6 pb-10 text-white"
          style={{ background: 'linear-gradient(140deg, #26a0a8 0%, #1c7f86 48%, #135f65 100%)', clipPath: 'polygon(0 0, 100% 0, 100% 78%, 0 100%)' }}
        >
          <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15">
            <RobotHead size={36} />
          </span>
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-white/70 uppercase">
              <ShieldCheck size={13} aria-hidden /> Smart Price AI
            </p>
            <p className="text-xl font-bold">{t.admin.panel}</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4 px-6 pt-2 pb-7">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight">{t.admin.loginTitle}</h1>
            <p className="mt-1 text-[13px] text-muted">{t.admin.loginSub}</p>
          </div>
          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
              <AlertCircle size={16} className="mt-px shrink-0" aria-hidden />
              {error}
            </div>
          )}
          <Field label={t.admin.email}>
            <input className={inputClass} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </Field>
          <Field label={t.admin.password}>
            <div className="relative">
              <input className={`${inputClass} pr-10`} type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={t.admin.showPassword}
                aria-pressed={show}
                className="absolute top-1/2 right-2 -translate-y-1/2 p-1.5 text-subtle hover:text-ink"
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>
          <Button type="submit" size="lg" loading={busy} disabled={status === 'loading'} className="w-full !rounded-full !bg-[#1c7f86] !text-white hover:!bg-[#176a70]">
            {t.admin.signIn}
          </Button>
        </form>
      </motion.div>
    </div>
  );
}
