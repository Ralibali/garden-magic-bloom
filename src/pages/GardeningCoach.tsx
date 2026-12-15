import { requireAiConsent } from '@/lib/aiConsent';
import AiReportButton from '@/components/AiReportButton';
import { isNativeApp } from '@/lib/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { Bot, Crown, ImagePlus, Leaf, Lock, MessageCircle, RefreshCw, Send, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import { FadeIn } from '@/components/animations';
import { useAuth } from '@/hooks/useAuth';
import GroProductSuggestion from '@/components/GroProductSuggestion';
import { recordProductActivity } from '@/lib/analytics';
import { localDateKey } from '@/lib/gardenToday';
import { approximateDataUrlBytes, compressImageFile, isImageDataUrl } from '@/lib/images';
import GroWeatherContext from '@/components/garden/GroWeatherContext';
import { GroStreamError, streamGroChat, type GroWeather } from '@/lib/groWeather';
import { readGroConversation, storeGroConversation, type GroConversationMessage } from '@/lib/groConversation';

const FREE_DAILY_LIMIT = 3;
const COACH_USAGE_KEY = 'gro-daily-usage';
const COACH_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gardening-coach`;
const MAX_IMAGE_BYTES = 1_500_000;

type Msg = GroConversationMessage;

function getDailyUsage(userId: string): { count: number; date: string } {
  try {
    const raw = localStorage.getItem(`${COACH_USAGE_KEY}:${userId || 'guest'}`);
    return raw ? JSON.parse(raw) : { count: 0, date: '' };
  } catch {
    return { count: 0, date: '' };
  }
}

function incrementUsage(userId: string) {
  const today = localDateKey();
  const usage = getDailyUsage(userId);
  const count = usage.date === today ? usage.count + 1 : 1;
  localStorage.setItem(`${COACH_USAGE_KEY}:${userId || 'guest'}`, JSON.stringify({ count, date: today }));
  return count;
}

function getRemainingToday(userId: string) {
  const today = localDateKey();
  const usage = getDailyUsage(userId);
  return usage.date === today ? Math.max(0, FREE_DAILY_LIMIT - usage.count) : FREE_DAILY_LIMIT;
}

function linkedContext(state: unknown, accountId: string) {
  if (!state || typeof state !== 'object') return null;
  const value = state as Record<string, unknown>;
  if (typeof value.sourceAccountId === 'string' && value.sourceAccountId !== accountId) return null;
  const prompt = typeof value.prompt === 'string' ? value.prompt : '';
  const imageData = isImageDataUrl(value.imageData) && approximateDataUrlBytes(value.imageData) <= MAX_IMAGE_BYTES ? value.imageData : '';
  if (!prompt && !imageData) return null;
  return { prompt, imageData, source: typeof value.source === 'string' ? value.source : 'linked_context' };
}

function hasLinkedState(state: unknown) {
  return !!state && typeof state === 'object' && ('prompt' in state || 'imageData' in state);
}

function GroUpsell() {
  const navigate = useNavigate();
  if (isNativeApp()) return <div className="p-4 bg-muted text-sm" role="status">Dagens gratisfrågor är slut. Välkommen tillbaka imorgon.</div>;
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[1.5rem] bg-background/88 p-4 backdrop-blur-md">
      <div className="premium-panel max-w-sm p-6 text-center">
        <div className="botanical-panel mx-auto flex h-16 w-16 items-center justify-center rounded-[1.35rem]"><Sparkles className="h-7 w-7 text-lime-200" /></div>
        <h3 className="mt-5 font-serif text-2xl">Fortsätt samtalet med Gro</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Dina {FREE_DAILY_LIMIT} gratisfrågor för idag är använda. Plus ger obegränsade frågor och låter Gro hjälpa dig genom hela säsongen.</p>
        <div className="mt-4 rounded-2xl border border-border/60 bg-muted/40 p-3 text-left text-xs text-muted-foreground"><MessageCircle className="mr-1.5 inline h-3.5 w-3.5" /> Gro känner redan till dina bäddar, sådder, växter, skördar och tidigare säsonger.</div>
        <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3 w-3" /> Plus · 99 kr per år</div>
        <Button onClick={() => navigate('/app/premium')} className="mt-3 w-full"><Crown className="h-4 w-4" /> Visa Plus</Button>
      </div>
    </div>
  );
}

export default function GardeningCoach() {
  const { user } = useAuth();
  if (!user?.id) return null;
  return <AccountGardeningCoach key={user.id} accountId={user.id} isPremium={user.subscription_status === 'premium'} />;
}

function AccountGardeningCoach({ accountId, isPremium }: { accountId: string; isPremium: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const initialContext = linkedContext(location.state, accountId);
  const [messages, setMessages] = useState<Msg[]>(() => readGroConversation(accountId));
  const [input, setInput] = useState(initialContext?.prompt || '');
  const [contextPrompt, setContextPrompt] = useState(initialContext ? initialContext.prompt || 'Bilden kommer från din fotodagbok.' : '');
  const [contextSource, setContextSource] = useState(initialContext?.source || 'gro');
  const [pendingImages, setPendingImages] = useState<string[]>(initialContext?.imageData ? [initialContext.imageData] : []);
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(() => getRemainingToday(accountId));
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  const request = useRef<{ id: string; controller: AbortController } | null>(null);
  // A saved conversation from before a reload replaces the welcome, so it is not asked for again.
  const welcome = useRef<'pending' | 'started' | 'suppressed'>(hasLinkedState(location.state) || messages.length ? 'suppressed' : 'pending');
  const scrollTimer = useRef<number>();
  const focusTimer = useRef<number>();

  const scrollToBottom = useCallback(() => {
    window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      if (active.current) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 40);
  }, []);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      request.current?.controller.abort();
      request.current = null;
      window.clearTimeout(scrollTimer.current);
      window.clearTimeout(focusTimer.current);
    };
  }, []);

  useEffect(() => {
    // The answer being written is saved once it is done; a reload mid-answer keeps the question.
    storeGroConversation(accountId, streamingId ? messages.filter(message => message.id !== streamingId) : messages);
  }, [accountId, messages, streamingId]);

  const sendMessages = useCallback(async (nextMessages: Msg[]) => {
    if (!active.current || request.current) return false;
    const controller = new AbortController();
    const assistantId = crypto.randomUUID();
    request.current = { id: assistantId, controller };
    setLoading(true);
    setStreamingId(assistantId);
    let accumulated = '';
    let weather: GroWeather | undefined;
    const ownsRequest = () => active.current && request.current?.id === assistantId;
    const canUpdate = () => ownsRequest() && !controller.signal.aborted;
    const upsertAssistant = () => {
      if (!canUpdate()) return;
      const answer: Msg = { id: assistantId, role: 'assistant', content: accumulated, ...(weather ? { weather } : {}) };
      setMessages(previous => {
        if (!active.current || controller.signal.aborted) return previous;
        return previous.some(message => message.id === assistantId)
          ? previous.map(message => message.id === assistantId ? answer : message)
          : [...previous, answer];
      });
      scrollToBottom();
    };

    try {
      const { supabase } = await import('@/integrations/supabase/client');
      const { data: { session } } = await supabase.auth.getSession();
      if (!canUpdate()) return false;
      if (!session || session.user.id !== accountId) throw new Error('Kontot har ändrats. Öppna Gro igen för att fortsätta.');
      requireAiConsent(accountId);
      await streamGroChat({
        url: COACH_URL, apiKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        messages: nextMessages, accessToken: session.access_token, signal: controller.signal,
        onDelta: chunk => { if (canUpdate()) { accumulated += chunk; upsertAssistant(); } },
        onWeather: context => { if (canUpdate()) { weather = context; upsertAssistant(); } },
      });
      return canUpdate();
    } catch (error: unknown) {
      if (!ownsRequest()) return false;
      if (!(error instanceof Error && error.name === 'AbortError')) {
        if (error instanceof GroStreamError && (error.code === 'free_limit_reached' || error.status === 429)) {
          localStorage.setItem(`${COACH_USAGE_KEY}:${accountId}`, JSON.stringify({ count: FREE_DAILY_LIMIT, date: localDateKey() }));
          setRemaining(0);
          const userId = nextMessages[nextMessages.length - 1]?.id;
          if (!accumulated) setMessages(previous => previous.filter(message => message.id !== assistantId && message.id !== userId));
        } else {
          setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, interrupted: true } : message));
          toast({ title: 'Gro kunde inte svara klart', description: error instanceof Error ? error.message : 'Försök igen.', variant: 'destructive' });
        }
      }
      return false;
    } finally {
      if (ownsRequest()) {
        request.current = null;
        setLoading(false);
        setStreamingId(null);
      }
    }
  }, [accountId, scrollToBottom]);

  useEffect(() => {
    const context = linkedContext(location.state, accountId);
    if (!hasLinkedState(location.state)) return;
    welcome.current = 'suppressed';
    if (context) {
      setInput(context.prompt);
      setPendingImages(context.imageData ? [context.imageData] : []);
      setContextPrompt(context.prompt || 'Bilden kommer från din fotodagbok.');
      setContextSource(context.source);
      focusTimer.current = window.setTimeout(() => { if (active.current) inputRef.current?.focus(); }, 80);
    }
    navigate(location.pathname, { replace: true, state: null });
  }, [accountId, location.pathname, location.state, navigate]);

  useEffect(() => {
    if (welcome.current !== 'pending') return;
    // Deferring also lets StrictMode clean up a discarded mount before starting an AI request.
    const timer = window.setTimeout(() => {
      if (!active.current || welcome.current !== 'pending') return;
      welcome.current = 'started';
      void sendMessages([]);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [sendMessages]);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const selected = Array.from(files).slice(0, 2 - pendingImages.length);
    for (const file of selected) {
      try {
        const dataUrl = await compressImageFile(file);
        if (!active.current) return;
        if (approximateDataUrlBytes(dataUrl) > MAX_IMAGE_BYTES) {
          toast({ title: 'Bilden är för stor', description: 'Välj en mindre bild.', variant: 'destructive' });
          continue;
        }
        setPendingImages((previous) => [...previous, dataUrl]);
      } catch {
        if (!active.current) return;
        toast({ title: 'Kunde inte läsa bilden', variant: 'destructive' });
      }
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleSend = async () => {
    const text = input.trim();
    if ((!text && !pendingImages.length) || loading || request.current || !active.current) return;
    if (!isPremium && getRemainingToday(accountId) <= 0) {
      toast({ title: 'Dagskvoten är använd', description: `Du har använt dina ${FREE_DAILY_LIMIT} gratisfrågor idag.`, variant: 'destructive' });
      return;
    }

    const images = pendingImages;
    const source = contextSource;
    const userMessage: Msg = { id: crypto.randomUUID(), role: 'user', content: text || 'Vad ser du på bilden?', images: images.length ? images : undefined };
    const nextMessages = [...messages.filter((message) => message.content || message.images?.length), userMessage];
    setInput('');
    setContextPrompt('');
    setContextSource('gro');
    setPendingImages([]);
    setMessages((previous) => [...previous, userMessage]);
    void recordProductActivity('gro_question_sent', { has_image: images.length > 0, source });
    scrollToBottom();
    const succeeded = await sendMessages(nextMessages);
    if (succeeded && active.current && !isPremium) {
      incrementUsage(accountId);
      setRemaining(getRemainingToday(accountId));
    }
  };

  const askForPriorities = () => {
    if (loading || request.current || !active.current) return;
    welcome.current = 'started';
    void sendMessages([]);
  };

  const startNewConversation = () => {
    if (loading || request.current) return;
    setMessages([]);
  };

  const clearLinkedContext = () => {
    setContextPrompt('');
    setContextSource('gro');
    setInput('');
    setPendingImages([]);
  };

  return (
    <div className="relative mx-auto flex h-[calc(100vh-11rem)] max-w-4xl flex-col overflow-hidden rounded-[1.6rem] border border-border/65 bg-card/82 shadow-[var(--card-shadow)] md:h-[calc(100vh-7.5rem)]">
      <FadeIn>
        <header className="botanical-panel flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
          <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.08]"><Leaf className="h-5 w-5 text-lime-200" /></div><div><h1 className="font-serif text-xl text-white">Gro</h1><p className="text-xs text-white/55">Din odling, din historik, konkreta nästa steg</p></div></div>
          <div className="flex items-center gap-2">
            {!!messages.length && !loading && <button type="button" onClick={startNewConversation} className="rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-[10px] font-semibold text-white/80 hover:bg-white/[0.12]">Nytt samtal</button>}
            {!isPremium && <div className="rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-[10px] font-semibold text-white/70">{remaining} frågor kvar idag</div>}
          </div>
        </header>
      </FadeIn>

      {!isPremium && remaining <= 0 && <GroUpsell />}

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4 scroll-smooth sm:p-5">
        {!messages.length && !loading && welcome.current !== 'pending' && <div className="mx-auto max-w-sm py-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-xl">🌿</div>
          <h2 className="mt-3 font-serif text-lg">Fråga Gro om din odling</h2>
          <p className="mt-1 text-sm text-muted-foreground">Skriv en fråga nedan, eller låt Gro gå igenom vad som är viktigast i din odling just nu.</p>
          <Button type="button" variant="outline" className="mt-4" onClick={askForPriorities}><Sparkles className="h-4 w-4" /> Vad är viktigast just nu?</Button>
        </div>}
        {messages.map((message, index) => (
          <div key={message.id || index} className={`flex items-end gap-2 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {message.role === 'assistant' && <div className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10"><span className="text-sm">🌿</span></div>}
            <div className={`min-w-0 max-w-[86%] rounded-2xl px-4 py-3 ${message.role === 'user' ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md border border-border/45 bg-primary/5 text-foreground'}`}>
              {!!message.images?.length && <div className="mb-2 flex flex-wrap gap-2">{message.images.map((source, imageIndex) => <img key={imageIndex} src={source} alt="" className="max-h-40 rounded-xl border border-border/40" />)}</div>}
              {message.role === 'assistant' ? <>
                <div className="prose prose-sm max-w-none break-words prose-headings:my-2 prose-headings:text-foreground prose-li:text-foreground/90 prose-p:my-1 prose-p:text-foreground/90 prose-strong:text-foreground dark:prose-invert"><ReactMarkdown>{message.content}</ReactMarkdown>{!!message.content && !loading && <AiReportButton content={message.content} />}</div>
                {loading && message.id === streamingId && !message.content && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Gro tänker…</p>}
                {message.interrupted && <p role="status" className="mt-2 text-xs text-muted-foreground">Svaret avbröts. Du kan ställa frågan igen.</p>}
                {message.weather && <GroWeatherContext weather={message.weather} />}
                {!!message.content && !message.interrupted && !loading && index === messages.length - 1 && <GroProductSuggestion text={message.content} />}
              </> : <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>}
            </div>
          </div>
        ))}
        {loading && messages[messages.length - 1]?.role !== 'assistant' && <div className="flex items-end gap-2"><div className="mb-1 flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">🌿</div><div className="rounded-2xl rounded-bl-md border border-border/45 bg-primary/5 px-4 py-3"><div className="flex items-center gap-2 text-sm text-muted-foreground"><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Gro tänker…</div></div></div>}
      </div>

      <footer className="border-t border-border/60 bg-background/65 p-3 backdrop-blur-xl sm:p-4">
        {contextPrompt && <div className="mb-2 flex items-start justify-between gap-3 rounded-xl border border-primary/15 bg-primary/6 px-3 py-2"><div className="flex gap-2 text-xs text-muted-foreground"><Bot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /><span>{contextSource === 'weather' ? 'Frågan är förifylld från vädret. Gro hämtar väderunderlaget när du skickar. Du kan ändra frågan först.' : 'Underlaget kommer från en annan del av din odlingsdagbok. Justera frågan eller skicka den som den är.'}</span></div><button onClick={clearLinkedContext} className="text-muted-foreground hover:text-foreground" aria-label="Ta bort förifyllt underlag"><X className="h-3.5 w-3.5" /></button></div>}
        {!!pendingImages.length && <div className="mb-2 flex flex-wrap gap-2">{pendingImages.map((source, index) => <div key={index} className="relative"><img src={source} alt="" className="h-16 w-16 rounded-xl border border-border object-cover" /><button onClick={() => setPendingImages((previous) => previous.filter((_, itemIndex) => itemIndex !== index))} className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground" aria-label="Ta bort bild"><X className="h-3 w-3" /></button></div>)}</div>}
        <div className="flex gap-2"><input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => handleFiles(event.target.files)} /><Button type="button" variant="outline" size="icon" onClick={() => fileRef.current?.click()} disabled={loading || pendingImages.length >= 2 || (!isPremium && remaining <= 0)} aria-label="Lägg till bild"><ImagePlus className="h-4 w-4" /></Button><Input ref={inputRef} aria-label="Fråga till Gro" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void handleSend(); } }} placeholder={!isPremium && remaining <= 0 ? (isNativeApp() ? 'Välkommen tillbaka imorgon' : 'Plus krävs för fler frågor idag') : 'Fråga om din odling eller fotografera en planta…'} disabled={loading || (!isPremium && remaining <= 0)} className="flex-1" /><Button aria-label="Skicka fråga" onClick={() => void handleSend()} disabled={loading || (!input.trim() && !pendingImages.length) || (!isPremium && remaining <= 0)} size="icon"><Send className="h-4 w-4" /></Button></div>
        <p className="mt-2 text-center text-[10px] text-muted-foreground">Gro ger AI-genererade råd och visar osäkerhet när underlaget inte räcker.</p>
      </footer>
    </div>
  );
}
