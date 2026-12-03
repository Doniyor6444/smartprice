/**
 * "Sign in with Google" (FRONTEND_API §1 "Google tugmasi").
 *   live + VITE_GOOGLE_CLIENT_ID → the official Google Identity Services button;
 *   demo mode                    → our own button that signs in to the local demo account;
 *   live without a client id     → a disabled button with an explanation (dev-login is offered instead).
 */
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { GOOGLE_CLIENT_ID } from '@/api';
import { useLayout } from '@/contexts/LayoutContext';
import { cn } from '@/utils/cn';

interface GoogleId {
  initialize(config: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }): void;
  renderButton(el: HTMLElement, options: Record<string, unknown>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let scriptPromise: Promise<GoogleId> | null = null;
/** One GIS initialisation per page; the active button decides who receives the credential. */
let activeHandler: ((idToken: string) => void) | null = null;

function loadGoogle(): Promise<GoogleId> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const id = window.google?.accounts.id;
      if (!id) return reject(new Error('GIS unavailable'));
      id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: ({ credential }) => activeHandler?.(credential) });
      resolve(id);
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('GIS failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function GoogleButton({ label, onCredential, busy }: { label: string; onCredential: (idToken: string) => void; busy?: boolean }) {
  const { apiMode } = useLayout();
  const host = useRef<HTMLDivElement>(null);
  const [gisFailed, setGisFailed] = useState(false);
  const useGis = apiMode === 'live' && !!GOOGLE_CLIENT_ID && !gisFailed;

  useEffect(() => {
    if (!useGis) return;
    activeHandler = onCredential;
    let cancelled = false;
    loadGoogle()
      .then((id) => {
        if (cancelled || !host.current) return;
        host.current.innerHTML = '';
        id.renderButton(host.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: host.current.offsetWidth || 320 });
      })
      .catch(() => !cancelled && setGisFailed(true));
    return () => {
      cancelled = true;
    };
  }, [useGis, onCredential]);

  if (useGis) return <div ref={host} className="flex h-11 w-full justify-center" />;

  const disabled = apiMode === 'live' || busy;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onCredential('demo')}
      className={cn(
        'flex h-11 w-full items-center justify-center gap-3 rounded-full border border-line-strong bg-surface text-sm font-medium text-ink transition-[background-color,transform,box-shadow] hover:bg-surface-2 hover:shadow-card active:scale-[0.98]',
        disabled && 'cursor-not-allowed opacity-55',
      )}
    >
      {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <GoogleMark />}
      {label}
    </button>
  );
}
