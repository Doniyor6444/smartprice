import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiFailure } from '@/api';
import { ChatInput, type ChatInputHandle } from '@/components/chat/ChatInput';
import { useChatHistory } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';

/** Entry screen (FRONTEND_GUIDE §6.1): one question, one field. A product name creates the product and opens the chat. */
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
      {/* Phones: content starts near the top so the field stays above the keyboard. Wider screens: centred. */}
      <div className="mx-auto flex min-h-full w-full max-w-xl flex-col px-5 pt-10 pb-8 sm:justify-center sm:px-6 sm:py-16">
        <h1 className="text-[44px] leading-[1.02] font-extrabold tracking-[-0.035em] text-balance sm:text-[64px]">{t.welcome.title}</h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-pretty text-muted">{t.welcome.subtitle}</p>

        <div className="mt-7">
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
        </div>

        <div className="mt-5">
          <p className="mb-2 text-[13px] text-subtle">{t.welcome.examplesTitle}</p>
          <div className="flex flex-wrap gap-2">
            {t.welcome.examples.map((example) => (
              <button
                key={example}
                type="button"
                disabled={creating}
                onClick={() => create(example)}
                className="h-10 rounded-full bg-surface-2 px-4 text-sm text-ink transition-colors hover:bg-surface-3 active:scale-[0.97] disabled:opacity-50"
              >
                {example}
              </button>
            ))}
          </div>
        </div>

        <ol className="mt-12 space-y-3 border-t border-line pt-6 text-sm text-muted sm:mt-14">
          {t.welcome.steps.map((step, i) => (
            <li key={step} className="flex items-baseline gap-3">
              <span className="w-4 shrink-0 font-semibold text-ink num">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
