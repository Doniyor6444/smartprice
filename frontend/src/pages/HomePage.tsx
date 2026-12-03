import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api, ApiFailure } from '@/api';
import { ChatInput, type ChatInputHandle } from '@/components/chat/ChatInput';
import { RobotIntro } from '@/components/brand/RobotIntro';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useChatHistory } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';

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
  const isPhone = useMediaQuery('(max-width: 639px)');

  const create = async (name: string) => {
    if (creating) return;
    setCreating(true);
    try {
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
          {/* Animated brand robot: shown only before the chat starts, plays its exit while the chat is created. */}
          <div className="relative mb-5">
            <RobotIntro size={isPhone ? 190 : 240} leaving={creating} />
          </div>
          <motion.p custom={1} variants={rise} className="mb-3 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text">
            {t.welcome.eyebrow}
          </motion.p>
          <motion.h1 custom={2} variants={rise} className="text-[28px] leading-[1.15] font-bold tracking-tight text-balance sm:text-[40px]">
            {t.welcome.title}
          </motion.h1>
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
        </motion.div>

      </div>
    </div>
  );
}
