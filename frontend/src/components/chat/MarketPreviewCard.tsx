/** "Internetdan topildi" — what the assistant found online, shown inside the chat (market_preview event). */
import { motion } from 'framer-motion';
import { ExternalLink, Globe } from 'lucide-react';
import type { MarketPreview } from '@/api';
import { useLanguage } from '@/contexts/LanguageContext';
import { money } from '@/utils/format';

export function MarketPreviewCard({ preview }: { preview: MarketPreview }) {
  const { t } = useLanguage();
  const offers = preview.offers.slice(0, 12);
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-2 w-full max-w-[560px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Globe size={15} className="text-brand-text" aria-hidden />
          {t.chat.preview.title}
        </p>
        <span className="text-xs text-muted">{t.chat.preview.found(preview.found)}</span>
      </div>
      {preview.stats && (
        <div className="grid grid-cols-2 gap-3 px-4 py-3 text-sm">
          <div>
            <p className="text-xs text-muted">{t.chat.preview.range}</p>
            <p className="font-semibold num">
              {money(preview.stats.min, t)} – {money(preview.stats.max, t)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted">{t.chat.preview.median}</p>
            <p className="font-semibold num">{money(preview.stats.median, t)}</p>
          </div>
        </div>
      )}
      {offers.length > 0 && (
        <ul className="scroll-thin max-h-60 divide-y divide-line overflow-y-auto border-t border-line">
          {offers.map((offer, i) => (
            <li key={`${offer.url}-${i}`}>
              <a
                href={offer.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${offer.title} — ${t.chat.preview.open}`}
                className="flex items-center gap-3 px-4 py-2 text-[13px] transition-colors hover:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{offer.title}</span>
                  <span className="block truncate text-xs text-muted">{offer.shop || offer.site}</span>
                </span>
                <span className="shrink-0 font-semibold num">{money(offer.price, t)}</span>
                <ExternalLink size={13} className="shrink-0 text-subtle" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}
