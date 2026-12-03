import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, Search } from 'lucide-react';
import { api, ApiFailure, isAbort, watchJob, type Job } from '@/api';
import { Button } from '@/components/ui/Button';
import { useChatHistory } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';

/** Waiting screen while the market job runs (FRONTEND_GUIDE §6.6). */
export function MarketPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const notify = useToast();
  const { touch } = useChatHistory();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    // Start the job once, even when StrictMode mounts the effect twice; stop polling on real unmount.
    if (started.current) return () => void (alive.current = false);
    started.current = true;
    const abort = { get aborted() { return !alive.current; } };
    const toReport = () => {
      touch(id, { stage: 'done' });
      navigate(`/p/${id}/report`, { replace: true });
    };

    (async () => {
      try {
        let jobId = params.get('job');
        if (!jobId) {
          const product = await api().getProduct(id);
          if (product.stage === 'done') return toReport();
          if (product.stage === 'analyzing_market') {
            // No job id in the URL (page reloaded): poll the market until collection finishes.
            for (;;) {
              const market = await api().getMarket(id);
              if (market.status !== 'collecting') return toReport();
              await new Promise((r) => setTimeout(r, 1500));
              if (abort.aborted) return;
            }
          }
          const result = await api().analyzeMarket(id);
          if (result.status === 'done') return toReport();
          jobId = result.jobId;
        }
        touch(id, { stage: 'analyzing_market' });
        const final = await watchJob(jobId, (j) => alive.current && setJob(j), abort);
        if (final.status === 'failed') {
          setError(final.error ?? t.market.failed);
          window.setTimeout(() => alive.current && toReport(), 2200); // the report still works without market data
          return;
        }
        if (alive.current) toReport();
      } catch (e) {
        if (isAbort(e)) return;
        if (e instanceof ApiFailure && e.code === 'MARKET_NOT_READY') {
          notify(e.message, 'error');
          navigate(`/p/${id}`, { replace: true });
          return;
        }
        if (e instanceof ApiFailure && e.status === 404) {
          notify(t.toast.notFound, 'error');
          navigate('/', { replace: true });
          return;
        }
        setError(e instanceof ApiFailure ? e.message : t.toast.network);
      }
    })();
    return () => void (alive.current = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const progress = job?.progress ?? 0;

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md text-center">
        <div className="relative mx-auto mb-8 size-24">
          <motion.span
            className="absolute inset-0 rounded-full bg-brand/15"
            animate={{ scale: [1, 1.35, 1], opacity: [0.6, 0, 0.6] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
            aria-hidden
          />
          <span className="absolute inset-3 flex items-center justify-center rounded-full bg-brand text-brand-ink shadow-card">
            {error ? <AlertTriangle size={30} /> : <Search size={30} />}
          </span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{t.market.title}</h1>

        <div className="mt-6" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={t.market.title}>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
            <motion.div
              className="h-full rounded-full bg-brand"
              initial={{ width: '2%' }}
              animate={{ width: `${Math.max(2, progress)}%` }}
              transition={{ type: 'spring', duration: 0.8, bounce: 0 }}
            />
          </div>
          <div className="mt-2 flex justify-between text-sm text-muted">
            <span className="truncate">{job?.step ?? t.common.loading}</span>
            <span className="num">{progress}%</span>
          </div>
        </div>
        {job && job.found > 0 && <p className="mt-3 text-sm font-medium text-brand-text num">{t.market.found(job.found)}</p>}
        {error && (
          <p role="alert" className="mt-5 rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn-ink">
            {error}
          </p>
        )}
        <div className="mt-8 flex justify-center gap-2">
          <Button variant="ghost" icon={<ArrowLeft size={16} />} onClick={() => navigate(`/p/${id}`)}>
            {t.market.backToChat}
          </Button>
        </div>
      </div>
    </div>
  );
}
