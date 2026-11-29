'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  X,
  Send,
  Bot,
  User,
  Lightbulb,
  Loader2,
  BookOpen,
  MousePointerClick,
  Info,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getDocForPage, MANUAL_GROUPS, screenshotSrc } from '@/lib/manual';
import type { ManualDoc } from '@/lib/manual';

/**
 * AI Page Guide — the sparkles button in the header of every portal.
 *
 * Opens a slide-over panel that explains the page the user is currently on:
 * what it is about, what every button does (rendered as visual replicas of the
 * real buttons), tips, and an "ask AI about this page" chat grounded on the
 * page guide content.
 */

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface PageGuideAiProps {
  portal: string;
  portalLabel: string;
  pageId: string;
  pageTitle: string;
  open: boolean;
  onClose: () => void;
  onOpenManual: () => void;
}

/** Fallback guide for pages that have no manual entry yet. */
const FALLBACK_DOC: ManualDoc = {
  id: '__fallback__',
  title: 'This page',
  summary: 'A page of your iSusuPro portal.',
  overview: [
    'This page is part of your iSusuPro portal. The full manual documents every page of every role — search it for any button or task.',
    'You can also ask the AI below anything about this page or the platform in general.',
  ],
  actions: [
    { label: 'Help & Manual', description: 'Opens the searchable in-app manual for every page and button.', variant: 'default' },
    { label: 'Susu AI', description: 'The floating assistant answers money questions with your real figures, in six Ghanaian languages.', variant: 'outline' },
  ],
  tips: ['Tap Help & Manual in the sidebar for the full documentation of every page.'],
};

function buildAiContext(doc: ManualDoc, pageTitle: string, portalLabel: string): Record<string, string> {
  const actions = (doc.actions ?? [])
    .slice(0, 12)
    .map((a) => `${a.label}: ${a.description}`);
  return {
    'Current page': `${pageTitle} (${portalLabel})`,
    'Page purpose': doc.summary,
    'Page guide': [
      `Page: ${doc.title}`,
      doc.summary,
      ...doc.overview.slice(0, 4),
      ...(actions.length ? ['Buttons on this page:'].concat(actions) : []),
      ...(doc.tips?.length ? ['Tips:'].concat(doc.tips.slice(0, 5)) : []),
    ].join('\n'),
  };
}

export function PageGuideAi({
  portal,
  portalLabel,
  pageId,
  pageTitle,
  open,
  onClose,
  onOpenManual,
}: PageGuideAiProps) {
  const found = getDocForPage(portal, pageId)
    ?? (pageId === 'manual'
      ? (() => {
          const g = MANUAL_GROUPS.find((x) => x.id === 'getting-started');
          const d = g?.pages.find((p) => p.id === 'getting-help');
          return d ? { group: g!, doc: d } : undefined;
        })()
      : undefined);
  const doc = found?.doc ?? FALLBACK_DOC;
  const chapterTitle = found?.group.title ?? portalLabel;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const threadRef = useRef<HTMLDivElement>(null);

  // Reset the conversation whenever the user moves to a different page
  const pageKey = `${portal}:${pageId}`;
  useEffect(() => {
    setMessages([]);
    setInput('');
    setError('');
  }, [pageKey]);

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [messages, busy]);

  // Escape closes the guide
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const suggestions = useMemo(() => {
    const first = doc.actions?.[0]?.label;
    return [
      `What is the ${doc.title} page for?`,
      first ? `How do I use “${first}”?` : 'What can I do on this page?',
      'Any tips for using this page?',
    ];
  }, [doc]);

  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setInput('');
    setError('');
    const next: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setBusy(true);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portal,
          language: 'en',
          context: buildAiContext(doc, pageTitle, portalLabel),
          messages: next.slice(-8),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.reply) throw new Error(data?.error || 'AI unavailable');
      setMessages([...next, { role: 'assistant', content: data.reply as string }]);
    } catch {
      setError('The AI guide is temporarily unavailable. The page guide below still has everything you need.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label={`AI Guide — ${pageTitle}`}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/40" onClick={onClose} />

          {/* Panel */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 360 }}
            className="absolute inset-y-0 right-0 w-full sm:max-w-md bg-background border-l shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="shrink-0 border-b px-4 py-3.5 safe-area-top">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Sparkles className="h-4 w-4" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider">AI Page Guide</span>
                  </div>
                  <h2 className="font-bold text-lg leading-tight truncate mt-0.5">{pageTitle}</h2>
                  <p className="text-xs text-muted-foreground">{chapterTitle} · {portalLabel}</p>
                </div>
                <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close AI guide" className="shrink-0">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {/* About */}
              <section className="px-4 py-4">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  <Info className="h-3.5 w-3.5" /> What this page is about
                </div>
                <p className="text-sm text-muted-foreground mb-2">{doc.summary}</p>
                {doc.overview.map((p, i) => (
                  <p key={i} className="text-sm leading-relaxed text-foreground/90 mb-2 last:mb-0">{p}</p>
                ))}
              </section>

              {/* Screenshot */}
              {doc.screenshot && (
                <section className="px-4 pb-4">
                  <div className="rounded-xl overflow-hidden border bg-muted/40">
                    <Image
                      src={screenshotSrc(doc.screenshot)}
                      alt={`${doc.title} screenshot`}
                      width={1440}
                      height={900}
                      className="w-full h-auto"
                      sizes="448px"
                    />
                  </div>
                </section>
              )}

              {/* Buttons */}
              {doc.actions && doc.actions.length > 0 && (
                <section className="px-4 pb-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2.5">
                    <MousePointerClick className="h-3.5 w-3.5" /> What each button does
                  </div>
                  <div className="space-y-2">
                    {doc.actions.map((action) => (
                      <div key={action.label} className="rounded-lg border bg-card p-3">
                        <Button
                          variant={action.variant === 'primary' ? 'default' : action.variant ?? 'default'}
                          size="sm"
                          className="pointer-events-none w-fit max-w-full h-8 text-xs justify-start mb-1.5"
                          tabIndex={-1}
                        >
                          <span className="truncate">{action.label}</span>
                        </Button>
                        <p className="text-sm text-muted-foreground leading-relaxed">{action.description}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Tips */}
              {doc.tips && doc.tips.length > 0 && (
                <section className="px-4 pb-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2.5">
                    <Lightbulb className="h-3.5 w-3.5" /> Tips
                  </div>
                  <ul className="space-y-1.5">
                    {doc.tips.map((tip, i) => (
                      <li key={i} className="flex gap-2 text-sm leading-relaxed">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                        <span className="text-foreground/90">{tip}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Ask AI */}
              <section className="px-4 pb-4">
                <div className="rounded-xl border bg-muted/30 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    <Bot className="h-3.5 w-3.5" /> Ask AI about this page
                  </div>

                  {messages.length === 0 && !busy && (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          onClick={() => ask(s)}
                          className="text-xs px-2.5 py-1.5 rounded-full border bg-background hover:border-primary/40 hover:text-primary transition-colors text-left"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}

                  <div ref={threadRef} className="max-h-72 overflow-y-auto space-y-2.5 mb-2.5" aria-live="polite">
                    {messages.map((m, i) => (
                      <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        {m.role === 'assistant' && (
                          <div className="h-6 w-6 shrink-0 rounded-full bg-emerald-600/15 flex items-center justify-center mt-0.5">
                            <Bot className="h-3.5 w-3.5 text-emerald-600" />
                          </div>
                        )}
                        <div
                          className={`rounded-2xl px-3 py-2 text-sm leading-relaxed max-w-[85%] whitespace-pre-wrap ${
                            m.role === 'user'
                              ? 'bg-primary text-primary-foreground rounded-br-sm'
                              : 'bg-background border rounded-bl-sm'
                          }`}
                        >
                          {m.content}
                        </div>
                        {m.role === 'user' && (
                          <div className="h-6 w-6 shrink-0 rounded-full bg-primary/15 flex items-center justify-center mt-0.5">
                            <User className="h-3.5 w-3.5 text-primary" />
                          </div>
                        )}
                      </div>
                    ))}
                    {busy && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
                      </div>
                    )}
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 text-xs text-destructive mb-2.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => { e.preventDefault(); ask(input); }}
                    className="flex gap-2"
                  >
                    <Input
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Ask anything about this page…"
                      aria-label="Ask the AI guide"
                      className="h-9 text-sm"
                    />
                    <Button type="submit" size="icon" className="h-9 w-9 shrink-0" disabled={busy || !input.trim()} aria-label="Send question">
                      <Send className="h-4 w-4" />
                    </Button>
                  </form>
                </div>
              </section>
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t px-4 py-3 safe-area-bottom">
              <Button variant="outline" size="sm" className="w-full" onClick={onOpenManual}>
                <BookOpen className="mr-1.5 h-4 w-4" />
                Open the full manual
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
