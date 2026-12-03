import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { MessageSquareText, Pencil, Printer, RefreshCw, Scale, Sparkles } from 'lucide-react';
import { api, ApiFailure, type Report } from '@/api';
import { BreakdownBars } from '@/components/costs/UnitCostCard';
import { Card, fadeUp, MotionBlock, PriceSlider, Scenarios, ShopsTable, SummaryCards, WarningBanner } from '@/components/report/ReportParts';
import { LeversCard, MarketDetails, VerdictCard } from '@/components/report/ReportInsights';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Controls';
import { useChatHistory } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { useToast } from '@/contexts/ToastContext';
import { RichText } from '@/utils/richText';

/** Result screen (FRONTEND_GUIDE §6.7, special cases §7). */
export function ReportPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const notify = useToast();
  const { apiMode } = useLayout();
  const { touch, remove } = useChatHistory();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const data = await api().getReport(id);
      setReport(data);
      if (apiMode === 'live') touch(id, { name: data.product.name, stage: data.product.stage });
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 404) {
        remove(id);
        notify(t.toast.notFound, 'error');
        navigate('/', { replace: true });
        return;
      }
      setError(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-muted">{t.report.loadError}</p>
        <Button variant="outline" icon={<RefreshCw size={16} />} onClick={load}>
          {t.common.retry}
        </Button>
      </div>
    );

  if (!report)
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6" aria-busy>
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );

  const unit = report.product.unit || t.common.unitFallback;
  const rec = report.recommendation;
  const warnings = [...report.warnings, ...report.calculation.warnings];

  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <MotionBlock initial="hidden" animate="show" className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:px-6 sm:py-8">
        <MotionBlock custom={0} variants={fadeUp} className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-brand-text uppercase">{t.stages.done}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[28px]">{t.report.title(report.product.name)}</h1>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            {apiMode === 'live' && (
              <Button size="sm" icon={<Scale size={14} />} onClick={() => navigate(`/p/${id}/compare`)} className="!bg-[#1c7f86] !text-white hover:!bg-[#176a70]">
                {t.compare.open}
              </Button>
            )}
            <Button variant="outline" size="sm" icon={<Printer size={14} />} onClick={() => window.print()}>
              {t.report.print}
            </Button>
            <Button variant="outline" size="sm" icon={<Pencil size={14} />} onClick={() => navigate(`/p/${id}`)}>
              {t.report.editCosts}
            </Button>
          </div>
        </MotionBlock>

        {apiMode === 'demo' && (
          <MotionBlock custom={1} variants={fadeUp}>
            <p className="rounded-xl border border-dashed border-warn-ink/30 bg-warn-bg px-4 py-3 text-[13px] text-warn-ink">{t.report.demoReport}</p>
          </MotionBlock>
        )}

        {report.verdict && (
          <MotionBlock custom={1} variants={fadeUp}>
            <VerdictCard verdict={report.verdict} />
          </MotionBlock>
        )}

        {!rec ? (
          <MotionBlock custom={2} variants={fadeUp}>
            <Card>
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <p className="text-muted">{t.report.noCosts}</p>
                <Button icon={<MessageSquareText size={16} />} onClick={() => navigate(`/p/${id}`)}>
                  {t.report.goToChat}
                </Button>
              </div>
            </Card>
          </MotionBlock>
        ) : (
          <>
            <MotionBlock custom={2} variants={fadeUp}>
              <SummaryCards report={report} unit={unit} />
            </MotionBlock>

            <MotionBlock custom={3} variants={fadeUp}>
              <div className="flex gap-3 rounded-2xl border border-brand/25 bg-brand-soft p-4 text-[15px] leading-relaxed">
                <Sparkles size={18} className="mt-0.5 shrink-0 text-brand-text" aria-hidden />
                <div>
                  <RichText text={rec.summary} />
                </div>
              </div>
            </MotionBlock>
          </>
        )}

        <MotionBlock custom={4} variants={fadeUp}>
          <WarningBanner warnings={warnings} />
        </MotionBlock>

        <div className="grid gap-4 lg:grid-cols-5">
          {report.calculation.breakdown.length > 0 && (
            <MotionBlock custom={5} variants={fadeUp} className="lg:col-span-2">
              <Card title={t.report.breakdown} className="h-full">
                <BreakdownBars breakdown={report.calculation.breakdown} />
              </Card>
            </MotionBlock>
          )}
          {rec && (
            <MotionBlock custom={6} variants={fadeUp} className={report.calculation.breakdown.length ? 'lg:col-span-3' : 'lg:col-span-5'}>
              <PriceSlider productId={id} report={report} unit={unit} />
            </MotionBlock>
          )}
        </div>

        <MotionBlock custom={7} variants={fadeUp}>
          <Scenarios scenarios={report.scenarios} recommendedPrice={rec?.price ?? null} unit={unit} />
        </MotionBlock>

        {report.levers && report.levers.length > 0 && (
          <MotionBlock custom={8} variants={fadeUp}>
            <LeversCard levers={report.levers} />
          </MotionBlock>
        )}

        <MotionBlock custom={9} variants={fadeUp}>
          <MarketDetails market={report.market} unit={unit} />
        </MotionBlock>

        {report.market.status === 'ready' && (
          <MotionBlock custom={10} variants={fadeUp}>
            <ShopsTable shops={report.market.shops} />
          </MotionBlock>
        )}
      </MotionBlock>
    </div>
  );
}
