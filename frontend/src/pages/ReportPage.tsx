import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { MessageSquareText, Pencil, RefreshCw } from 'lucide-react';
import { api, ApiFailure, type Report } from '@/api';
import { BreakdownBars } from '@/components/costs/UnitCostCard';
import { Card, LeversCard, OfficialNote, VerdictCard, BrandsCard, ExcludedList, MarketBasis, PriceSlider, Scenarios, ShopsTable, SummaryCards, WarningBanner } from '@/components/report/ReportParts';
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
      <div className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-6" aria-busy>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 rounded-3xl" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );

  const unit = report.product.unit || t.common.unitFallback;
  const rec = report.recommendation;
  const warnings = [...report.warnings, ...report.calculation.warnings];

  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <div className="animate-in mx-auto w-full max-w-3xl space-y-4 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:px-6 lg:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-h-11 min-w-0 items-center max-lg:pl-14">
            <h1 className="text-[22px] leading-tight font-extrabold tracking-[-0.02em] text-balance sm:text-[34px]">{report.product.name}</h1>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" icon={<Pencil size={14} />} onClick={() => navigate(`/p/${id}`)}>
              {t.report.editCosts}
            </Button>
          </div>
        </div>

        {apiMode === 'demo' && (
          <div>
            <p className="rounded-xl border border-dashed border-warn-ink/30 bg-warn-bg px-4 py-3 text-[13px] text-warn-ink">{t.report.demoReport}</p>
          </div>
        )}

        {!rec ? (
          <div>
            <Card>
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <p className="text-muted">{t.report.noCosts}</p>
                <Button icon={<MessageSquareText size={16} />} onClick={() => navigate(`/p/${id}`)}>
                  {t.report.goToChat}
                </Button>
              </div>
            </Card>
          </div>
        ) : (
          <>
            <VerdictCard verdict={report.verdict} />
            <div>
              <SummaryCards report={report} unit={unit} />
            </div>

            <div>
              <div className="rounded-3xl bg-surface p-4 text-base leading-relaxed shadow-card sm:p-6 sm:text-[15px]">
                <RichText text={rec.summary} />
              </div>
            </div>
          </>
        )}

        <LeversCard levers={report.levers} />
        <div>
          <WarningBanner warnings={warnings} />
        </div>

        <div className="grid gap-4">
          {report.calculation.breakdown.length > 0 && (
            <div className="min-w-0">
              <Card title={t.report.breakdown} className="h-full">
                <BreakdownBars breakdown={report.calculation.breakdown} />
              </Card>
            </div>
          )}
          {rec && (
            <div className="min-w-0">
              <PriceSlider productId={id} report={report} unit={unit} />
            </div>
          )}
        </div>

        <div>
          <Scenarios scenarios={report.scenarios} recommendedPrice={rec?.price ?? null} unit={unit} />
        </div>

        <OfficialNote official={report.market.official} />

        {report.market.status === 'ready' && (
          <div>
            <div className="space-y-4">
              <MarketBasis text={report.market.basis?.text} />
              <BrandsCard brands={report.market.brands} />
              <ShopsTable shops={report.market.shops} />
            </div>
          </div>
        )}
        {report.market.status !== 'collecting' && <ExcludedList excluded={report.market.excluded} />}
      </div>
    </div>
  );
}
