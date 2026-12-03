/**
 * The opening conversation (FRONTEND_API §1a, FRONTEND_GUIDE §3.2a): before the first product the
 * assistant gets to know the seller in a few short questions, then opens the product itself.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { api, ApiFailure, type BusinessProfile, type IntroQuestion, type IntroView } from '@/api';
import { ChatInput, type ChatInputHandle } from '@/components/chat/ChatInput';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useChatHistory } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { groupDigits } from '@/utils/format';

interface Line {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  /** Waiting for the answer: shows what the assistant is doing. */
  pending?: 'thinking' | 'searching';
  failed?: boolean;
}

const EMPTY: BusinessProfile = { activity: null, role: null, mainProduct: null, monthlyVolume: null, salesChannel: null, region: null };

export function IntroChat() {
  const { t } = useLanguage();
  const { finishIntro } = useAuth();
  const { upsert } = useChatHistory();
  const navigate = useNavigate();
  const [lines, setLines] = useState<Line[]>([]);
  const [profile, setProfile] = useState<BusinessProfile>(EMPTY);
  const [question, setQuestion] = useState<IntroQuestion | null>(null);
  const [product, setProduct] = useState<{ id: string; name?: string } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'busy' | 'error'>('loading');
  const input = useRef<ChatInputHandle>(null);
  const end = useRef<HTMLDivElement>(null);

  const show = useCallback((view: IntroView) => {
    setLines(view.messages.map((m) => ({ id: m.id, role: m.role, content: m.content })));
    setProfile(view.profile);
    setQuestion(view.question);
    setProduct(view.completed && view.productId ? { id: view.productId } : null);
    setState('ready');
  }, []);

  const load = useCallback(() => {
    setState('loading');
    api().getIntro().then(show).catch(() => setState('error'));
  }, [show]);
  useEffect(load, [load]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lines, question, product]);

  const open = (target: { id: string; name?: string }) => {
    upsert({ id: target.id, name: target.name ?? profile.mainProduct ?? '', stage: 'collecting_costs' });
    finishIntro();
    navigate(`/p/${target.id}`);
  };

  const send = async (message: string) => {
    if (state !== 'ready' || product) return;
    const replyId = `r${Date.now()}`;
    setState('busy');
    setQuestion(null);
    setLines((all) => [...all, { id: `u${Date.now()}`, role: 'user', content: message }, { id: replyId, role: 'assistant', content: '', pending: 'thinking' }]);
    const patch = (change: Partial<Line> | ((line: Line) => Partial<Line>)) =>
      setLines((all) => all.map((line) => (line.id === replyId ? { ...line, ...(typeof change === 'function' ? change(line) : change) } : line)));
    try {
      let failed = '';
      await api().sendIntro(message, (e) => {
        if (e.event === 'token') patch((line) => ({ content: line.content + e.data.text, pending: undefined }));
        else if (e.event === 'profile') setProfile(e.data);
        else if (e.event === 'question') setQuestion({ slot: e.data.slot, text: '', quickReplies: e.data.quickReplies });
        else if (e.event === 'activity') patch((line) => (line.content ? {} : { pending: 'searching' }));
        else if (e.event === 'product') setProduct(e.data);
        else if (e.event === 'error') failed = e.data.message;
      });
      if (failed) patch({ content: failed, pending: undefined, failed: true });
      else patch({ pending: undefined });
    } catch (error) {
      patch({ content: error instanceof ApiFailure ? error.message : t.intro.failed, pending: undefined, failed: true });
    }
    setState('ready');
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus();
  };

  const restart = () => {
    setState('loading');
    api().restartIntro().then(show).catch(() => setState('error'));
  };

  const chips = [
    profile.activity,
    profile.mainProduct,
    profile.role && t.intro.role[profile.role],
    profile.monthlyVolume && t.intro.volume(groupDigits(profile.monthlyVolume)),
    profile.salesChannel,
    profile.region,
  ].filter((chip): chip is string => Boolean(chip));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="shrink-0 border-b border-line bg-surface/70 px-4 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-[17px] font-bold tracking-tight">{t.intro.title}</h1>
            <p className="text-[13px] text-muted">{t.intro.sub}</p>
          </div>
          <div className="flex items-center gap-3 text-[13px]">
            {lines.length > 1 && !product && (
              <button type="button" onClick={restart} className="flex items-center gap-1 text-muted hover:text-ink">
                <RotateCcw size={13} aria-hidden /> {t.intro.restart}
              </button>
            )}
            {!product && (
              <button type="button" onClick={finishIntro} className="font-medium text-brand-text hover:underline">
                {t.intro.skip}
              </button>
            )}
          </div>
        </div>
        <div className="mx-auto mt-2.5 flex w-full max-w-2xl flex-wrap items-center gap-1.5" aria-label={t.intro.about}>
          <span className="text-xs font-medium text-subtle">{t.intro.about}:</span>
          {chips.length === 0 && <span className="text-xs text-subtle">{t.intro.aboutEmpty}</span>}
          <AnimatePresence initial={false}>
            {chips.map((chip) => (
              <motion.span
                key={chip}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="max-w-[220px] truncate rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-text"
              >
                {chip}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      </header>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-6" aria-live="polite">
          {state === 'loading' && <p className="py-10 text-center text-sm text-muted">{t.intro.thinking}</p>}
          {state === 'error' && (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm text-muted">{t.intro.loadError}</p>
              <Button variant="outline" size="sm" onClick={load}>
                {t.common.retry}
              </Button>
            </div>
          )}
          {lines.map((line) =>
            line.role === 'user' ? (
              <motion.div key={line.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
                <div className="max-w-[85%] rounded-[20px] rounded-br-md bg-brand px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-brand-ink sm:max-w-[75%]">{line.content}</div>
              </motion.div>
            ) : (
              <motion.div key={line.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
                <span className="mt-0.5 hidden size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface sm:flex" aria-hidden>
                  <Logo size={20} />
                </span>
                <div
                  className={
                    'w-fit max-w-full rounded-[20px] rounded-tl-md border bg-surface px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap shadow-card sm:max-w-[92%] ' +
                    (line.failed ? 'border-danger/40 text-danger' : 'border-line text-ink')
                  }
                >
                  {line.pending ? <span className="animate-pulse text-muted">{line.pending === 'searching' ? t.intro.searching : t.intro.thinking}</span> : line.content}
                </div>
              </motion.div>
            ),
          )}

          {question && question.quickReplies.length > 0 && state === 'ready' && !product && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap gap-2 sm:pl-11">
              {question.quickReplies.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  onClick={() => send(reply)}
                  className="rounded-full border border-line-strong bg-surface px-3.5 py-1.5 text-sm font-medium transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand-text"
                >
                  {reply}
                </button>
              ))}
            </motion.div>
          )}

          {product && state === 'ready' && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-center pt-2">
              <Button size="lg" onClick={() => open(product)}>
                {t.intro.continue}
                <ArrowRight size={16} aria-hidden />
              </Button>
            </motion.div>
          )}
          <div ref={end} />
        </div>
      </div>

      {!product && state !== 'error' && (
        <div className="shrink-0 px-4 pb-4 sm:px-6 sm:pb-6">
          <div className="mx-auto w-full max-w-2xl">
            <ChatInput
              ref={input}
              autoFocus={window.matchMedia('(pointer: fine)').matches}
              onSend={send}
              busy={state === 'busy'}
              disabled={state === 'loading'}
              maxLength={1000}
              placeholder={t.intro.placeholder}
            />
          </div>
        </div>
      )}
    </div>
  );
}
