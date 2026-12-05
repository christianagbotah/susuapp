'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Search,
  X,
  FileDown,
  Loader2,
  ChevronLeft,
  ChevronRight,
  List,
  ArrowUpRight,
  Lightbulb,
  HelpCircle,
  BookOpen,
  User,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import {
  MANUAL_GROUPS,
  MANUAL_VERSION,
  MANUAL_UPDATED,
  groupForPortal,
  searchManual,
  manualStats,
  screenshotSrc,
} from '@/lib/manual';
import type { ManualDoc, ManualGroup } from '@/lib/manual';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function highlightTokens(text: string, tokens: string[]): React.ReactNode[] {
  if (!tokens.length) return [text];
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'ig');
  const parts = text.split(re);
  return parts.map((part, i) =>
    tokens.some((t) => t.toLowerCase() === part.toLowerCase())
      ? <mark key={i} className="bg-yellow-200/70 dark:bg-yellow-500/40 rounded px-0.5 text-foreground">{part}</mark>
      : <span key={i}>{part}</span>,
  );
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9₵%]+/i)
    .filter((t) => t.length >= 2);
}

function chapterIcon(groupId: string): React.ReactNode {
  if (groupId === 'getting-started') return <BookOpen className="h-3.5 w-3.5" />;
  if (groupId === 'glossary') return <HelpCircle className="h-3.5 w-3.5" />;
  return <Users className="h-3.5 w-3.5" />;
}

/** The manual says "primary"; the Button component calls it "default". */
function buttonVariant(v: string | undefined): 'default' | 'link' | 'destructive' | 'outline' | 'secondary' | 'ghost' {
  if (v === 'primary') return 'default';
  if (v === 'link' || v === 'destructive' || v === 'outline' || v === 'secondary' || v === 'ghost') return v;
  return 'default';
}

interface DocRef {
  groupId: string;
  docId: string;
}

// ---------------------------------------------------------------------------
// Navigation tree (sidebar on desktop, drawer on mobile)
// ---------------------------------------------------------------------------

function ManualNavTree({
  groups,
  selected,
  onSelect,
}: {
  groups: ManualGroup[];
  selected: DocRef;
  onSelect: (ref: DocRef) => void;
}) {
  return (
    <nav aria-label="Manual contents" className="space-y-4">
      {groups.map((group) => (
        <div key={group.id}>
          <div className="flex items-center gap-1.5 px-2 mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {chapterIcon(group.id)}
            {group.title}
          </div>
          <div className="space-y-0.5">
            {group.pages.map((doc) => {
              const isActive = selected.groupId === group.id && selected.docId === doc.id;
              return (
                <button
                  key={doc.id}
                  onClick={() => onSelect({ groupId: group.id, docId: doc.id })}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                    isActive
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {doc.title}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// One manual page (document view)
// ---------------------------------------------------------------------------

function DocView({
  group,
  doc,
  ownPortal,
  onNavigate,
}: {
  group: ManualGroup;
  doc: ManualDoc;
  ownPortal: boolean;
  onNavigate: (page: string) => void;
}) {
  return (
    <article className="w-full min-w-0 max-w-3xl [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mb-2">
        {chapterIcon(group.id)}
        <span>{group.title}</span>
        {ownPortal && (
          <Badge variant="secondary" className="text-[10px] px-1.5 h-5 font-medium">Your portal</Badge>
        )}
      </div>

      <h1 className="text-xl sm:text-2xl font-bold tracking-tight mb-2">{doc.title}</h1>
      <p className="text-muted-foreground mb-5">{doc.summary}</p>

      {doc.screenshot && (
        <figure className="mb-5">
          <div className="rounded-xl overflow-hidden border bg-muted/40">
            <Image
              src={screenshotSrc(doc.screenshot)}
              alt={`${doc.title} — ${group.title} screenshot`}
              width={1440}
              height={900}
              className="w-full h-auto"
              sizes="(max-width: 768px) 100vw, 700px"
            />
          </div>
          <figcaption className="mt-2 text-xs text-muted-foreground text-center">
            Screenshot — {group.title}: {doc.title}
          </figcaption>
        </figure>
      )}

      <div className="space-y-4 mb-6">
        {doc.overview.map((p, i) => (
          <p key={i} className="leading-relaxed text-foreground/90">{p}</p>
        ))}
      </div>

      {doc.actions && doc.actions.length > 0 && (
        <section className="mb-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
            Buttons &amp; what they do
          </h2>
          <div className="space-y-2.5">
            {doc.actions.map((action) => (
              <div
                key={action.label}
                className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4 rounded-lg border bg-card p-3.5"
              >
                <div className="min-w-0 sm:shrink-0 sm:w-44 flex items-center">
                  <Button
                    variant={buttonVariant(action.variant)}
                    size="sm"
                    className="pointer-events-none w-fit max-w-full h-auto min-h-8 py-1.5 whitespace-normal text-xs text-left justify-start"
                    tabIndex={-1}
                  >
                    <span className="min-w-0 break-words">{action.label}</span>
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed flex-1 min-w-0">{action.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {doc.tips && doc.tips.length > 0 && (
        <section className="mb-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">Tips</h2>
          <ul className="space-y-2">
            {doc.tips.map((tip, i) => (
              <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
                <Lightbulb className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                <span className="text-foreground/90">{tip}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {doc.faqs && doc.faqs.length > 0 && (
        <section className="mb-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
            Frequently asked
          </h2>
          <div className="space-y-3">
            {doc.faqs.map((faq, i) => (
              <div key={i} className="rounded-lg border bg-card p-3.5">
                <p className="font-medium text-sm mb-1">{faq.q}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {ownPortal && (
        <Button onClick={() => onNavigate(doc.id)} variant="outline" size="sm" className="mb-2 max-w-full h-auto min-h-10 whitespace-normal text-left">
          Open this page in the app
          <ArrowUpRight className="ml-1.5 h-4 w-4" />
        </Button>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Search results view
// ---------------------------------------------------------------------------

function SearchResults({
  query,
  results,
  onSelect,
}: {
  query: string;
  results: ReturnType<typeof searchManual>;
  onSelect: (ref: DocRef) => void;
}) {
  const tokens = tokenizeQuery(query);
  return (
    <div className="w-full min-w-0 max-w-3xl [overflow-wrap:anywhere]">
      <h1 className="text-lg font-semibold mb-1">
        {results.length} result{results.length === 1 ? '' : 's'} for &ldquo;{query}&rdquo;
      </h1>
      <p className="text-sm text-muted-foreground mb-5">
        Searched every page, button label, tip and FAQ across all portals.
      </p>
      {results.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <HelpCircle className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
          <p className="font-medium">No matches found</p>
          <p className="text-sm text-muted-foreground mt-1">
            Try a different word — e.g. &ldquo;payout&rdquo;, &ldquo;reconcile&rdquo;, &ldquo;STR&rdquo; or a button name.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {results.map(({ group, doc, snippet }) => (
            <button
              key={`${group.id}:${doc.id}`}
              onClick={() => onSelect({ groupId: group.id, docId: doc.id })}
              className="w-full min-w-0 text-left rounded-lg border bg-card p-3.5 hover:border-primary/40 hover:bg-muted/50 transition-colors"
            >
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <Badge variant="outline" className="text-[10px] px-1.5 font-medium">{group.title}</Badge>
                <span className="font-medium text-sm">{doc.title}</span>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">{highlightTokens(snippet, tokens)}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function UserManual({ portal, onNavigate }: { portal: string; onNavigate: (page: string) => void }) {
  const myGroup = groupForPortal(portal);
  const stats = useMemo(() => manualStats(), []);

  const [scope, setScope] = useState<'role' | 'all'>('role');
  const [query, setQuery] = useState('');
  const [contentsOpen, setContentsOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<'' | 'full' | 'chapter'>('');
  const [selected, setSelected] = useState<DocRef>(() => ({
    groupId: myGroup ? myGroup.id : MANUAL_GROUPS[0].id,
    docId: 'dashboard',
  }));

  const groups: ManualGroup[] = useMemo(
    () => (scope === 'role'
      ? MANUAL_GROUPS.filter((g) => g.id === 'getting-started' || g.id === 'glossary' || g.id === portal)
      : MANUAL_GROUPS),
    [scope, portal],
  );

  // Keep the selection inside the visible scope
  useEffect(() => {
    if (!groups.some((g) => g.id === selected.groupId)) {
      setSelected({ groupId: myGroup ? myGroup.id : groups[0].id, docId: 'dashboard' });
    }
  }, [groups, selected.groupId, myGroup]);

  const currentGroup = groups.find((g) => g.id === selected.groupId);
  const currentDoc = currentGroup?.pages.find((p) => p.id === selected.docId);

  const flatIndex = useMemo(
    () => groups.flatMap((g) => g.pages.map((d) => ({ groupId: g.id, docId: d.id }))),
    [groups],
  );
  const currentIdx = flatIndex.findIndex((r) => r.groupId === selected.groupId && r.docId === selected.docId);
  const prev = currentIdx > 0 ? flatIndex[currentIdx - 1] : null;
  const next = currentIdx >= 0 && currentIdx < flatIndex.length - 1 ? flatIndex[currentIdx + 1] : null;

  const results = useMemo(() => (query.trim() ? searchManual(query) : []), [query]);

  const selectDoc = (ref: DocRef) => {
    if (!groups.some((g) => g.id === ref.groupId)) setScope('all');
    setSelected(ref);
    setQuery('');
    setContentsOpen(false);
  };

  const downloadPdf = async (kind: 'full' | 'chapter') => {
    setPdfBusy(kind);
    try {
      const { exportManualPdf } = await import('@/lib/manual/pdf-export');
      await exportManualPdf({ scope: kind === 'full' ? 'full' : 'portal', portal });
      toast.success(
        kind === 'full'
          ? 'Full user manual downloaded (PDF)'
          : `${myGroup?.title ?? 'Your portal'} chapter downloaded (PDF)`,
      );
    } catch (error) {
      console.error('PDF export failed:', error);
      toast.error('Could not generate the PDF. Please try again.');
    } finally {
      setPdfBusy('');
    }
  };

  return (
    <div className="w-full min-w-0 [overflow-wrap:anywhere]">
      {/* Header */}
      <div className="mb-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="min-w-0 w-full sm:w-auto">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Help &amp; User Manual</h1>
              <Badge variant="secondary" className="font-medium">v{MANUAL_VERSION}</Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Every page and button of all {stats.groups} chapters — search, read, or download the full PDF.
              Updated {MANUAL_UPDATED}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full min-w-0 sm:w-auto">
            {/* Scope toggle */}
            <div className="flex min-w-0 max-w-full rounded-lg border bg-muted/50 p-0.5" role="tablist" aria-label="Manual scope">
              <button
                role="tab"
                aria-selected={scope === 'role'}
                onClick={() => setScope('role')}
                className={`flex items-center gap-1.5 px-2.5 py-2 min-h-9 rounded-md text-xs font-medium transition-colors ${
                  scope === 'role' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <User className="h-3.5 w-3.5" /> My role
              </button>
              <button
                role="tab"
                aria-selected={scope === 'all'}
                onClick={() => setScope('all')}
                className={`flex items-center gap-1.5 px-2.5 py-2 min-h-9 rounded-md text-xs font-medium transition-colors ${
                  scope === 'all' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Users className="h-3.5 w-3.5" /> All roles
              </button>
            </div>

            {/* PDF download */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="min-h-10 max-w-full whitespace-normal" disabled={pdfBusy !== ''}>
                  {pdfBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileDown className="mr-1.5 h-4 w-4" />}
                  {pdfBusy ? 'Generating…' : 'Download PDF'}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs">Choose what to download</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => downloadPdf('full')}>
                  <BookOpen className="mr-2 h-4 w-4" />
                  <div>
                    <p className="text-sm font-medium">Full manual</p>
                    <p className="text-xs text-muted-foreground">All {stats.groups} chapters · {stats.pages} pages · {stats.buttons} buttons</p>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => downloadPdf('chapter')} disabled={!myGroup}>
                  <User className="mr-2 h-4 w-4" />
                  <div>
                    <p className="text-sm font-medium">{myGroup?.title ?? 'My portal'} only</p>
                    <p className="text-xs text-muted-foreground">{myGroup?.pages.length ?? 0} pages · your chapter</p>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Search + mobile contents */}
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0 max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
              placeholder="Search the manual…"
              className="pl-9 pr-9 h-10"
              aria-label="Search the user manual"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button
            variant="outline"
            size="icon"
            className="lg:hidden h-10 w-10"
            onClick={() => setContentsOpen(true)}
            aria-label="Open manual contents"
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Body: nav + content */}
      <div className="flex w-full min-w-0 gap-8 items-start">
        {/* Desktop sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-6 max-h-[calc(100dvh-8rem)] overflow-y-auto pb-6">
          <ManualNavTree groups={groups} selected={selected} onSelect={selectDoc} />
        </aside>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {query.trim() ? (
            <SearchResults query={query} results={results} onSelect={selectDoc} />
          ) : currentGroup && currentDoc ? (
            <>
              <DocView
                group={currentGroup}
                doc={currentDoc}
                ownPortal={currentGroup.id === portal}
                onNavigate={onNavigate}
              />
              {/* Prev / next */}
              <div aria-label="Manual page navigation" role="navigation" className="grid grid-cols-2 gap-2 mt-8 pt-4 border-t w-full min-w-0 max-w-3xl">
                {prev ? (
                  <Button variant="outline" size="sm" aria-label="Previous manual page" className="w-full min-w-0 h-auto min-h-11 whitespace-normal justify-start items-center text-left py-2" onClick={() => { selectDoc(prev); window.scrollTo(0, 0); }}>
                    <ChevronLeft className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{groups.find((g) => g.id === prev.groupId)?.pages.find((d) => d.id === prev.docId)?.title}</span>
                  </Button>
                ) : <span />}
                {next ? (
                  <Button variant="outline" size="sm" aria-label="Next manual page" className="w-full min-w-0 h-auto min-h-11 whitespace-normal justify-end items-center text-right py-2" onClick={() => { selectDoc(next); window.scrollTo(0, 0); }}>
                    <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{groups.find((g) => g.id === next.groupId)?.pages.find((d) => d.id === next.docId)?.title}</span>
                    <ChevronRight className="h-4 w-4 shrink-0" />
                  </Button>
                ) : <span />}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Mobile contents drawer */}
      {contentsOpen && (
        <div
          className="fixed inset-0 z-[70] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Manual contents"
        >
          <div className="absolute inset-0 bg-black/50" onClick={() => setContentsOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[85%] max-w-xs bg-background border-r shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 h-14 border-b shrink-0">
              <p className="font-semibold">Contents</p>
              <Button variant="ghost" size="icon" onClick={() => setContentsOpen(false)} aria-label="Close contents">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 safe-area-bottom">
              <ManualNavTree groups={groups} selected={selected} onSelect={selectDoc} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
