import type { ManualDoc, ManualGroup } from './types';
import { gettingStartedGroup, glossaryGroup } from './getting-started';
import { customerGroup } from './portal-customer';
import { agentGroup, treasurerGroup, tellerGroup, fieldSupervisorGroup } from './portal-field';
import { branchManagerGroup, loanOfficerGroup } from './portal-credit';
import { accountantGroup, complianceGroup } from './portal-office';
import { adminGroup } from './portal-admin';

export * from './types';

// ---------------------------------------------------------------------------
// Screenshot URLs — cache-busted
// ---------------------------------------------------------------------------

/**
 * Version of the screenshot set in `public/manual/`. Bump whenever the
 * screenshots are re-taken: the version query makes every layer (browser
 * cache, service worker, Next image optimizer) treat the new files as
 * brand-new URLs, so no reader can ever be served a stale manual image.
 */
export const SCREENSHOT_VERSION = '2026-11-29-3';

/**
 * `/manual/foo.jpg` → `/manual/foo.jpg?v=2026-11-29-3`.
 * Use for EVERY render of a manual screenshot (web viewer, AI Page Guide,
 * PDF export) so all three load the same never-stale URL.
 */
export function screenshotSrc(path: string): string {
  if (!path) return path;
  return path.includes('?') ? path : `${path}?v=${SCREENSHOT_VERSION}`;
}

/** The complete manual, in reading order (PDF & sidebar follow this). */
export const MANUAL_GROUPS: ManualGroup[] = [
  gettingStartedGroup,
  customerGroup,
  agentGroup,
  treasurerGroup,
  tellerGroup,
  loanOfficerGroup,
  branchManagerGroup,
  fieldSupervisorGroup,
  accountantGroup,
  complianceGroup,
  adminGroup,
  glossaryGroup,
];

/** Portal id → chapter (null for the two non-portal chapters). */
export function groupForPortal(portal: string): ManualGroup | undefined {
  return MANUAL_GROUPS.find((g) => g.id === portal);
}

/** Find the manual page describing a concrete portal page (used by the AI Page Guide). */
export function getDocForPage(
  portal: string,
  pageId: string,
): { group: ManualGroup; doc: ManualDoc } | undefined {
  const group = groupForPortal(portal);
  if (!group) return undefined;
  const doc = group.pages.find((d) => d.id === pageId);
  return doc ? { group, doc } : undefined;
}

// ---------------------------------------------------------------------------
// Full-text search
// ---------------------------------------------------------------------------

export interface ManualSearchResult {
  group: ManualGroup;
  doc: ManualDoc;
  /** Short text around the first match, for a results snippet. */
  snippet: string;
  score: number;
}

interface Haystack {
  doc: ManualDoc;
  group: ManualGroup;
  fields: { text: string; weight: number }[];
  fullText: string;
}

const haystackCache: Haystack[] | null = null;

function buildHaystacks(): Haystack[] {
  const out: Haystack[] = [];
  for (const group of MANUAL_GROUPS) {
    for (const doc of group.pages) {
      const fields: { text: string; weight: number }[] = [
        { text: doc.title, weight: 12 },
        { text: group.title, weight: 4 },
        { text: doc.summary, weight: 6 },
      ];
      for (const p of doc.overview) fields.push({ text: p, weight: 2 });
      for (const a of doc.actions ?? []) {
        fields.push({ text: a.label, weight: 8 });
        fields.push({ text: a.description, weight: 2 });
      }
      for (const t of doc.tips ?? []) fields.push({ text: t, weight: 2 });
      for (const f of doc.faqs ?? []) {
        fields.push({ text: f.q, weight: 4 });
        fields.push({ text: f.a, weight: 2 });
      }
      out.push({
        doc,
        group,
        fields,
        fullText: fields.map((f) => f.text).join('\n'),
      });
    }
  }
  return out;
}

let haystacks: Haystack[] | null = haystackCache;

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9₵%]+/i)
    .filter((t) => t.length >= 2);
}

/** Search every page: title > button labels > summary > body. Empty query → []. */
export function searchManual(query: string, limit = 30): ManualSearchResult[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  if (!haystacks) haystacks = buildHaystacks();

  const results: ManualSearchResult[] = [];
  for (const h of haystacks) {
    let score = 0;
    let matched = false;
    for (const token of tokens) {
      let tokenScore = 0;
      for (const field of h.fields) {
        if (field.text.toLowerCase().includes(token)) {
          tokenScore = Math.max(tokenScore, field.weight);
        }
      }
      if (tokenScore > 0) {
        matched = true;
        score += tokenScore;
      }
    }
    if (!matched) continue;
    // Small boost so exact multi-word titles rank first
    const titleLower = h.doc.title.toLowerCase();
    if (titleLower.includes(query.toLowerCase())) score += 10;

    results.push({
      group: h.group,
      doc: h.doc,
      score,
      snippet: makeSnippet(h.fullText, tokens),
    });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

function makeSnippet(text: string, tokens: string[]): string {
  const lower = text.toLowerCase();
  let idx = -1;
  for (const t of tokens) {
    const i = lower.indexOf(t);
    if (i >= 0 && (idx === -1 || i < idx)) idx = i;
  }
  if (idx === -1) return text.slice(0, 140);
  const start = Math.max(0, idx - 55);
  const end = Math.min(text.length, idx + 105);
  return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\n/g, ' · ') + (end < text.length ? '…' : '');
}

// ---------------------------------------------------------------------------
// PDF metadata helpers
// ---------------------------------------------------------------------------

export function manualStats(): { pages: number; groups: number; buttons: number } {
  let pages = 0;
  let buttons = 0;
  for (const g of MANUAL_GROUPS) {
    pages += g.pages.length;
    for (const d of g.pages) buttons += d.actions?.length ?? 0;
  }
  return { pages, groups: MANUAL_GROUPS.length, buttons };
}
