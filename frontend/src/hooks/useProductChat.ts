/**
 * All state of one product conversation (FRONTEND_GUIDE §5–6): messages, streaming, costs and the
 * unit-cost calculation. The unit cost is never computed here: it is always re-read from the backend.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  api,
  ApiFailure,
  apiMode,
  isAbort,
  watchJob,
  type ActivityKind,
  type Calculation,
  type ChatInputBody,
  type Cost,
  type CostCategory,
  type CostList,
  type CostPatch,
  type CostTemplate,
  type Job,
  type MarketPreview,
  type NewCost,
  type Product,
  type Questions,
  type Rates,
} from '@/api';
import { useChatHistory } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';

export interface UiMessage {
  /** Never changes, unlike `id`, which the server assigns when the reply is complete. React keys use this. */
  key: string;
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  streaming?: boolean;
  /** Error text when the reply failed; the bubble shows a "Resend" button. */
  failed?: string;
  /** Costs the AI recorded while writing this reply. */
  costsAdded?: Cost[];
  /** Checkbox card attached to this message (AI suggestions or costs read from a file). */
  suggestions?: Cost[];
  suggestionsSource?: 'ai' | 'file';
  suggestionsDone?: boolean;
  /** Created by the UI (file upload notice), not stored by the backend. */
  local?: boolean;
  /** What the assistant is busy with before it starts writing (activity event). */
  activity?: ActivityKind;
  /** "Found on the internet" card (market_preview event). */
  preview?: MarketPreview;
}

export type LoadState = 'loading' | 'ready' | 'error';

const EMPTY_COSTS: CostList = { confirmed: [], suggested: [], missingCategories: [] };
const tmpId = () => `tmp_${Math.random().toString(36).slice(2, 10)}`;
const nowIso = () => new Date().toISOString();
/** Identity of a message that exists only in the interface until the server stores it. */
const local = () => {
  const id = tmpId();
  return { key: id, id, createdAt: nowIso() };
};

export function useProductChat(productId: string) {
  const { t } = useLanguage();
  const notify = useToast();
  const navigate = useNavigate();
  const history = useChatHistory();
  const { touch, remove } = history;

  const [state, setState] = useState<LoadState>('loading');
  const [product, setProduct] = useState<Product | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [costs, setCosts] = useState<CostList>(EMPTY_COSTS);
  const [calculation, setCalculation] = useState<Calculation | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [uploadJob, setUploadJob] = useState<Job | null>(null);
  const [questions, setQuestions] = useState<Questions | null>(null);
  const [templates, setTemplates] = useState<CostTemplate[]>([]);
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);

  const errorText = useCallback(
    (error: unknown) => (error instanceof ApiFailure ? error.message : error instanceof TypeError ? t.toast.network : t.toast.error),
    [t],
  );

  const handleNotFound = useCallback(() => {
    remove(productId);
    notify(t.toast.notFound, 'error');
    navigate('/', { replace: true });
  }, [navigate, notify, productId, remove, t.toast.notFound]);

  const fail = useCallback(
    (error: unknown) => {
      if (isAbort(error)) return;
      if (error instanceof ApiFailure && error.status === 404 && error.code === 'PRODUCT_NOT_FOUND') return handleNotFound();
      notify(errorText(error), 'error');
    },
    [errorText, handleNotFound, notify],
  );

  /** Progress of the mandatory questions (GET /products/:id/questions); optional, never blocks the chat. */
  const refreshQuestions = useCallback(async () => {
    try {
      const q = await api().getQuestions(productId);
      if (alive.current) setQuestions(q);
    } catch {
      /* older backends or demo data: the progress line just stays hidden */
    }
  }, [productId]);

  // ---------- load / restore (FRONTEND_GUIDE §9) ----------
  const load = useCallback(async () => {
    setState('loading');
    try {
      const [p, m, c, calc] = await Promise.all([
        api().getProduct(productId),
        api().getMessages(productId),
        api().getCosts(productId),
        api().getCalculation(productId),
      ]);
      if (!alive.current) return;
      const restored: UiMessage[] = m.messages.map((msg) => ({ ...msg, key: msg.id }));
      // Pending suggestions survive a reload: re-attach the card to the last assistant message.
      if (c.suggested.length) {
        const lastAssistant = [...restored].reverse().find((x) => x.role === 'assistant');
        if (lastAssistant) {
          lastAssistant.suggestions = c.suggested;
          lastAssistant.suggestionsSource = c.suggested.every((s) => s.source === 'file') ? 'file' : 'ai';
        }
      }
      setProduct(p);
      setMessages(restored);
      setCosts(c);
      setCalculation(calc);
      setState('ready');
      touch(productId, { name: p.name, stage: p.stage });
      refreshQuestions();
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof ApiFailure && error.status === 404) return handleNotFound();
      setState('error');
    }
  }, [handleNotFound, productId, touch, refreshQuestions]);

  useEffect(() => {
    alive.current = true;
    setQuestions(null);
    setMessages([]);
    setProduct(null);
    setCalculation(null);
    setCosts(EMPTY_COSTS);
    load();
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    if (product) touch(product.id, { name: product.name, stage: product.stage });
  }, [product, touch]);

  const refreshCosts = useCallback(async () => {
    const [c, calc] = await Promise.all([api().getCosts(productId), api().getCalculation(productId)]);
    if (!alive.current) return;
    setCosts(c);
    setCalculation(calc);
  }, [productId]);

  const refreshCalculation = useCallback(async () => {
    const calc = await api().getCalculation(productId);
    if (alive.current) setCalculation(calc);
  }, [productId]);

  const patchMessage = (id: string, patch: Partial<UiMessage> | ((m: UiMessage) => Partial<UiMessage>)) =>
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)));

  // ---------- chat (FRONTEND_GUIDE §6.2) ----------
  const streamingRef = useRef(false);
  /** Sends a user message, or the costs_confirmed signal (no user bubble), and streams the reply. */
  const stream = useCallback(
    async (body: ChatInputBody) => {
      if (streamingRef.current) return;
      streamingRef.current = true;
      const replyId = tmpId();
      setMessages((list) => [
        ...list,
        ...('message' in body ? [{ ...local(), role: 'user' as const, content: body.message }] : []),
        { key: replyId, id: replyId, role: 'assistant', content: '', createdAt: nowIso(), streaming: true },
      ]);
      setStreaming(true);
      const abort = new AbortController();
      controller.current = abort;
      let costsChanged = false;
      let currentId = replyId;

      try {
        await api().sendChat(
          productId,
          body,
          (e) => {
            switch (e.event) {
              case 'token':
                patchMessage(currentId, (m) => ({ content: m.content + e.data.text, activity: undefined }));
                break;
              case 'reset':
                // The text so far was not the answer; the real one follows.
                patchMessage(currentId, { content: '' });
                break;
              case 'activity':
                patchMessage(currentId, { activity: e.data.kind });
                break;
              case 'market_preview':
                patchMessage(currentId, { preview: e.data });
                break;
              case 'cost_added':
                costsChanged = true;
                setCosts((c) => ({ ...c, confirmed: [...c.confirmed.filter((x) => x.id !== e.data.cost.id), e.data.cost] }));
                patchMessage(currentId, (m) => ({ costsAdded: [...(m.costsAdded ?? []), e.data.cost] }));
                break;
              case 'suggestions':
                costsChanged = true;
                patchMessage(currentId, { suggestions: e.data.items, suggestionsSource: 'ai', suggestionsDone: false });
                break;
              case 'product_updated':
                setProduct(e.data.product);
                break;
              case 'stage':
                setProduct((p) => (p ? { ...p, stage: e.data.stage } : p));
                break;
              case 'market_started':
                navigate(`/p/${productId}/market?job=${encodeURIComponent(e.data.jobId)}`);
                break;
              case 'done':
                patchMessage(currentId, { id: e.data.messageId, streaming: false });
                currentId = e.data.messageId;
                break;
              case 'error':
                patchMessage(currentId, { streaming: false, failed: e.data.message });
                break;
            }
          },
          abort.signal,
        );
      } catch (error) {
        if (!isAbort(error)) patchMessage(currentId, { streaming: false, failed: errorText(error) });
      } finally {
        streamingRef.current = false;
        if (alive.current) {
          patchMessage(currentId, { streaming: false, activity: undefined });
          // A reply that ended with nothing to show (aborted, or only an event) leaves no empty bubble behind.
          setMessages((list) => list.filter((m) => m.id !== currentId || m.content || m.failed || m.suggestions?.length || m.costsAdded?.length || m.preview));
          setStreaming(false);
          if (costsChanged) refreshCosts().catch(() => undefined);
          refreshQuestions();
        }
      }
    },
    [errorText, navigate, productId, refreshCosts, refreshQuestions],
  );

  const send = useCallback(
    (text: string) => {
      const message = text.trim();
      if (message) return stream({ message });
    },
    [stream],
  );

  /** Resends the user message that preceded a failed reply. */
  const resend = useCallback(
    (failedId: string) => {
      const index = messages.findIndex((m) => m.id === failedId);
      const userMessage = [...messages.slice(0, index)].reverse().find((m) => m.role === 'user');
      if (!userMessage) return;
      setMessages((list) => list.filter((m) => m.id !== failedId && m.id !== userMessage.id));
      send(userMessage.content);
    },
    [messages, send],
  );

  // ---------- suggestions (FRONTEND_GUIDE §6.4) ----------
  const confirmSuggestions = useCallback(
    async (messageId: string, rows: { id: string; accepted: boolean; amount?: number }[]) => {
      let pendingLeft = 0;
      try {
        const list = await api().confirmCosts(productId, rows);
        setCosts(list);
        pendingLeft = list.suggested.length;
        patchMessage(messageId, { suggestionsDone: true });
        const [calc, p] = await Promise.all([api().getCalculation(productId), api().getProduct(productId)]);
        setCalculation(calc);
        setProduct(p);
      } catch (error) {
        fail(error);
        throw error;
      }
      // Once nothing is left to confirm, the assistant goes on to the next question by itself
      // (FRONTEND_API §3 "costs_confirmed"). Demo mode replays a recorded conversation, so it does not take this signal.
      if (apiMode() === 'live' && pendingLeft === 0) stream({ event: 'costs_confirmed' });
    },
    [fail, productId, stream],
  );

  // ---------- cost panel (FRONTEND_GUIDE §6.3) ----------
  const addCost = useCallback(
    async (cost: NewCost) => {
      try {
        await api().addCost(productId, cost);
        await refreshCosts();
        setProduct(await api().getProduct(productId));
        notify(t.costs.saved);
      } catch (error) {
        fail(error);
        throw error;
      }
    },
    [fail, notify, productId, refreshCosts, t.costs.saved],
  );

  const updateCost = useCallback(
    async (costId: string, patch: CostPatch) => {
      try {
        const updated = await api().updateCost(costId, patch);
        setCosts((c) => ({ ...c, confirmed: c.confirmed.map((x) => (x.id === costId ? updated : x)) }));
        await refreshCalculation();
        notify(t.costs.saved);
      } catch (error) {
        fail(error);
        throw error;
      }
    },
    [fail, notify, refreshCalculation, t.costs.saved],
  );

  const deleteCost = useCallback(
    async (costId: string) => {
      try {
        await api().deleteCost(costId);
        await refreshCosts();
        setProduct(await api().getProduct(productId));
        notify(t.costs.deleted, 'info');
      } catch (error) {
        fail(error);
      }
    },
    [fail, notify, productId, refreshCosts, t.costs.deleted],
  );

  const skipCategory = useCallback(
    async (category: CostCategory) => {
      try {
        setCosts(await api().skipCategory(productId, category));
        await refreshCalculation();
        setProduct(await api().getProduct(productId));
      } catch (error) {
        fail(error);
      }
    },
    [fail, productId, refreshCalculation],
  );

  const updateRates = useCallback(
    async (rates: Partial<Rates>) => {
      try {
        setProduct(await api().updateProduct(productId, { rates }));
        await refreshCalculation();
        notify(t.costs.ratesSaved);
      } catch (error) {
        fail(error);
        throw error;
      }
    },
    [fail, notify, productId, refreshCalculation, t.costs.ratesSaved],
  );

  // ---------- activity type (FRONTEND_API "Mahsulot turi va savollar") ----------
  const loadTemplates = useCallback(async () => {
    if (templates.length) return;
    try {
      const { templates: list } = await api().getCostTemplates();
      if (alive.current) setTemplates(list);
    } catch {
      /* the picker just stays empty */
    }
  }, [templates.length]);

  /** Choosing another type restarts the questions for it; recorded costs stay. */
  const setTemplate = useCallback(
    async (id: string | null) => {
      try {
        setProduct(await api().updateProduct(productId, { costTemplate: id }));
        await refreshQuestions();
        notify(t.chat.templateSaved);
      } catch (error) {
        fail(error);
      }
    },
    [fail, notify, productId, refreshQuestions, t.chat.templateSaved],
  );

  // ---------- file upload (FRONTEND_GUIDE §6.5) ----------
  const upload = useCallback(
    async (file: File) => {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['xlsx', 'csv', 'pdf', 'jpg', 'jpeg', 'png'].includes(ext)) return notify(t.costs.uploadType, 'error');
      if (file.size > 10 * 1024 * 1024) return notify(t.costs.uploadTooBig, 'error');
      try {
        setUploadJob({ id: '', type: 'upload', status: 'queued', progress: 0, step: t.costs.uploading, found: 0 });
        const { jobId } = await api().upload(productId, file);
        const job = await watchJob(jobId, (j) => alive.current && setUploadJob(j));
        if (!alive.current) return;
        if (job.status === 'failed') {
          notify(job.error ?? t.toast.error, 'error');
          return;
        }
        const list = await api().getCosts(productId);
        setCosts(list);
        const fromFile = list.suggested.filter((s) => s.source === 'file');
        setMessages((m) => [
          ...m,
          {
            ...local(),
            role: 'assistant',
            local: true,
            content: job.found === 0 || fromFile.length === 0 ? t.costs.uploadNone : t.costs.uploadFound(fromFile.length),
            suggestions: fromFile.length ? fromFile : undefined,
            suggestionsSource: 'file',
          },
        ]);
      } catch (error) {
        fail(error);
      } finally {
        if (alive.current) setUploadJob(null);
      }
    },
    [fail, notify, productId, t],
  );

  // ---------- market (FRONTEND_GUIDE §6.6) ----------
  const [startingMarket, setStartingMarket] = useState(false);
  const startMarket = useCallback(async () => {
    setStartingMarket(true);
    try {
      const { jobId, status } = await api().analyzeMarket(productId);
      navigate(status === 'done' ? `/p/${productId}/report` : `/p/${productId}/market?job=${encodeURIComponent(jobId)}`);
    } catch (error) {
      fail(error);
    } finally {
      if (alive.current) setStartingMarket(false);
    }
  }, [fail, navigate, productId]);

  return {
    state,
    reload: load,
    product,
    messages,
    costs,
    calculation,
    streaming,
    send,
    resend,
    confirmSuggestions,
    addCost,
    updateCost,
    deleteCost,
    skipCategory,
    updateRates,
    upload,
    uploadJob,
    startMarket,
    startingMarket,
    questions,
    templates,
    loadTemplates,
    setTemplate,
  };
}

export type ProductChat = ReturnType<typeof useProductChat>;
