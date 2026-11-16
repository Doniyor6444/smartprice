import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowUpRight, Calculator, LineChart, Store } from 'lucide-react';
import { api, ApiFailure } from '@/api';
import { ChatInput, type ChatInputHandle } from '@/components/chat/ChatInput';
import { Logo } from '@/components/layout/Logo';
import { useChatHistory } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';

const FEATURE_ICONS = [Calculator, Store, LineChart];

const rise = {
  hidden: { opacity: 0, y: 12 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.05 + i * 0.06, duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } }),
};

/** Entry screen (FRONTEND_GUIDE §6.1): a product name creates the product and opens the chat. */
export function HomePage() {
  const { t } = useLanguage();
  const notify = useToast();
  const navigate = useNavigate();
  const { upsert } = useChatHistory();
  const [creating, setCreating] = useState(false);
  const input = useRef<ChatInputHandle>(null);

  const create = async (name: string) => {
    if (creating) return;
    setCreating(true);
    try {
      await api().ensureSession();
      const product = await api().createProduct(name);
      upsert({ id: product.id, name: product.name, stage: product.stage });
      navigate(`/p/${product.id}`);
    } catch (error) {
      notify(error instanceof ApiFailure ? error.message : error instanceof TypeError ? t.toast.network : t.toast.error, 'error');
      setCreating(false);
    }
  };

  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-16">
        <motion.div initial="hidden" animate="show" className="flex flex-col items-center text-center">
          <motion.div custom={0} variants={rise} className="relative mb-6">
            <span className="flex size-16 items-center justify-center rounded-2xl border border-line bg-surface shadow-card">
              <Logo size={40} />
            </span>
          </motion.div>
          <motion.p custom={1} variants={rise} className="mb-3 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text">
            {t.welcome.eyebrow}
          </motion.p>
          <motion.h1 custom={2} variants={rise} className="text-[28px] leading-[1.15] font-bold tracking-tight text-balance sm:text-[40px]">
            {t.welcome.title}
          </motion.h1>
          <motion.p custom={3} variants={rise} className="mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-muted sm:text-base">
            {t.welcome.subtitle}
          </motion.p>
        </motion.div>

        <motion.div initial="hidden" animate="show" custom={4} variants={rise} className="mt-8">
          <ChatInput
            ref={input}
            size="lg"
            autoFocus={window.matchMedia('(pointer: fine)').matches}
            onSend={create}
            busy={creating}
            minLength={2}
            maxLength={120}
            placeholder={t.welcome.placeholder}
            submitLabel={t.welcome.start}
          />
          <div className="mt-4">
            <p className="mb-2 text-center text-xs font-medium text-subtle">{t.welcome.examplesTitle}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {t.welcome.examples.map((example) => (
                <button
                  key={example}
                  type="button"
                  disabled={creating}
                  onClick={() => create(example)}
                  className="group flex h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-4 text-sm text-ink transition-[background-color,border-color,transform] hover:border-brand/50 hover:bg-brand-soft active:scale-[0.97] disabled:opacity-50"
                >
                  {example}
                  <ArrowUpRight size={14} className="text-subtle transition-colors group-hover:text-brand-text" aria-hidden />
                </button>
              ))}
            </div>
          </div>
        </motion.div>

        <motion.ul initial="hidden" animate="show" className="mt-12 grid gap-3 sm:grid-cols-3">
          {t.welcome.features.map((feature, i) => {
            const Icon = FEATURE_ICONS[i];
            return (
              <motion.li key={feature.title} custom={5 + i} variants={rise} className="rounded-2xl border border-line bg-surface p-4">
                <span className="mb-3 flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
                  <Icon size={18} aria-hidden />
                </span>
                <h2 className="text-sm font-semibold">{feature.title}</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{feature.text}</p>
              </motion.li>
            );
          })}
        </motion.ul>
      </div>
    </div>
  );
}
