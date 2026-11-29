/**
 * Client-side PDF export of the full user manual (jsPDF).
 *
 * Everything is drawn with the standard PDF fonts (Helvetica), so the file is
 * small and renders everywhere. Ghanaian cedi signs and arrows are
 * transliterated (₵ → GHS, → -> ->) because the WinAnsi font encoding does not
 * carry them.
 *
 * The table of contents is built with a two-pass render: pass 1 lays out the
 * body on a scratch document and records each entry's page, the TOC is
 * paginated on a second scratch document, then the final document is assembled
 * as cover + TOC + body with adjusted page numbers. Content is fully
 * deterministic, so pass 1 and the final pass paginate identically.
 */

import { jsPDF } from 'jspdf';
import {
  MANUAL_GROUPS,
  MANUAL_VERSION,
  MANUAL_UPDATED,
  groupForPortal,
  manualStats,
  screenshotSrc,
} from '.';
import type { ManualGroup } from './types';

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

export interface ExportOptions {
  /** 'full' — every chapter; 'portal' — only the caller's portal chapter. */
  scope: 'full' | 'portal';
  /** Current portal id (required for scope='portal', used for filenames otherwise). */
  portal: string;
}

const PAGE_W = 210;
const PAGE_H = 297;
const M_LEFT = 17;
const M_RIGHT = 17;
const M_TOP = 18;
const M_BOTTOM = 16;
const CONTENT_W = PAGE_W - M_LEFT - M_RIGHT;
const CONTENT_BOTTOM = PAGE_H - M_BOTTOM;

const INK: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [100, 116, 139];
const BRAND: [number, number, number] = [5, 150, 105];
const BRAND_DARK: [number, number, number] = [4, 108, 78];
const LINE: [number, number, number] = [226, 232, 240];
const SOFT_BG: [number, number, number] = [248, 250, 252];

interface TocEntry {
  label: string;
  level: 0 | 1; // 0 = chapter, 1 = page
  page: number; // recorded in body pass (1-based, cover-less); offset later
}

/** Transliterate characters the standard PDF fonts cannot encode. */
function sanitize(s: string): string {
  return s
    .replace(/₵\s*(?=\d)/g, 'GHS ')
    .replace(/₵/g, 'GHS')
    .replace(/→/g, '->')
    .replace(/[✓★]/g, '');
}

// ---------------------------------------------------------------------------
// Cursor-based renderer
// ---------------------------------------------------------------------------

class BodyRenderer {
  y = M_TOP;
  /** Sequential figure numbers for the screenshot captions. */
  figures = 0;
  constructor(
    private doc: jsPDF,
    private images: Map<string, { data: string; format: 'PNG' | 'JPEG' }>,
    private entries: TocEntry[] | null,
  ) {}

  private ensure(h: number) {
    if (this.y + h > CONTENT_BOTTOM) {
      this.doc.addPage();
      this.y = M_TOP;
    }
  }

  chapter(title: string, subtitle: string) {
    this.doc.addPage();
    this.y = M_TOP + 6;
    this.entries?.push({ label: title, level: 0, page: this.doc.getNumberOfPages() });

    const d = this.doc;
    d.setTextColor(...MUTED);
    d.setFont('helvetica', 'bold');
    d.setFontSize(9);
    d.text('CHAPTER', M_LEFT, this.y);
    this.y += 11;

    d.setTextColor(...BRAND);
    d.setFont('helvetica', 'bold');
    d.setFontSize(21);
    d.text(sanitize(title), M_LEFT, this.y);
    this.y += 7.5;

    d.setTextColor(...MUTED);
    d.setFont('helvetica', 'italic');
    d.setFontSize(10.5);
    d.text(sanitize(subtitle), M_LEFT, this.y);
    this.y += 8;
  }

  docHeading(title: string, summary: string, groupTitle: string) {
    this.ensure(46);
    this.entries?.push({ label: title, level: 1, page: this.doc.getNumberOfPages() });

    const d = this.doc;
    // Group context above the heading when we're continuing mid-chapter
    d.setTextColor(...BRAND);
    d.setFont('helvetica', 'bold');
    d.setFontSize(7.5);
    d.text(sanitize(groupTitle.toUpperCase()), M_LEFT, this.y);
    this.y += 6.5;

    d.setTextColor(...INK);
    d.setFont('helvetica', 'bold');
    d.setFontSize(14.5);
    d.text(sanitize(title), M_LEFT, this.y);
    this.y += 6;

    // Summary lead
    const lines = d.splitTextToSize(sanitize(summary), CONTENT_W) as string[];
    d.setTextColor(...MUTED);
    d.setFont('helvetica', 'italic');
    d.setFontSize(9.5);
    d.text(lines, M_LEFT, this.y);
    this.y += lines.length * 4.5 + 4;
  }

  paragraphs(texts: string[]) {
    const d = this.doc;
    d.setFont('helvetica', 'normal');
    d.setFontSize(9.5);
    d.setTextColor(...INK);
    for (const p of texts) {
      const lines = d.splitTextToSize(sanitize(p), CONTENT_W) as string[];
      for (const line of lines) {
        this.ensure(5.6);
        d.text(line, M_LEFT, this.y);
        this.y += 4.6;
      }
      this.y += 2.6;
    }
    this.y += 1.4;
  }

  subHeading(label: string) {
    this.ensure(16);
    const d = this.doc;
    d.setTextColor(...MUTED);
    d.setFont('helvetica', 'bold');
    d.setFontSize(8);
    d.text(sanitize(label.toUpperCase()), M_LEFT, this.y);
    this.y += 2.2;
    d.setDrawColor(...LINE);
    d.setLineWidth(0.3);
    d.line(M_LEFT, this.y, M_LEFT + CONTENT_W, this.y);
    this.y += 5.5;
  }

  actionRow(label: string, description: string, variant: string) {
    const d = this.doc;
    const chipColW = 46;
    const textX = M_LEFT + chipColW + 4;
    const textW = CONTENT_W - chipColW - 4;

    d.setFont('helvetica', 'normal');
    d.setFontSize(8.6);
    const lines = d.splitTextToSize(sanitize(description), textW) as string[];
    const rowH = Math.max(10.5, lines.length * 4.1 + 4.5);

    this.ensure(rowH);

    // Row separator
    d.setDrawColor(...LINE);
    d.setLineWidth(0.2);
    d.line(M_LEFT, this.y - 2, M_LEFT + CONTENT_W, this.y - 2);

    // Chip (a visual replica of the button)
    d.setFont('helvetica', 'bold');
    d.setFontSize(8);
    const chipText = sanitize(label);
    const chipTextW = d.getTextWidth(chipText);
    const chipW = Math.min(chipColW, chipTextW + 7);
    const chipH = 6.6;
    const chipY = this.y + 0.6;
    const rx = 1.4;

    let fill: [number, number, number] | null = SOFT_BG;
    let border: [number, number, number] | null = null;
    let text: [number, number, number] = INK;
    if (variant === 'primary') { fill = BRAND; text = [255, 255, 255]; }
    else if (variant === 'outline') { fill = null; border = BRAND; text = BRAND_DARK; }
    else if (variant === 'destructive') { fill = null; border = [220, 38, 38]; text = [185, 28, 28]; }
    else if (variant === 'ghost') { fill = null; border = [203, 213, 225]; text = MUTED; }

    if (fill) { d.setFillColor(...fill); }
    if (border) { d.setDrawColor(...border); d.setLineWidth(0.35); }
    const style = fill && border ? 'FD' : fill ? 'F' : 'S';
    d.roundedRect(M_LEFT, chipY, chipW, chipH, rx, rx, style as 'F' | 'S' | 'FD');
    d.setTextColor(...text);
    let shown = chipText;
    while (d.getTextWidth(shown) + 7 > chipColW && shown.length > 2) shown = shown.slice(0, -2) + '…';
    d.text(shown, M_LEFT + chipW / 2, chipY + chipH / 2 + 0.9, { align: 'center' });

    // Description
    d.setFont('helvetica', 'normal');
    d.setFontSize(8.6);
    d.setTextColor(...INK);
    d.text(lines, textX, this.y + 4);

    this.y += rowH;
  }

  bullets(items: string[]) {
    const d = this.doc;
    d.setFontSize(9);
    for (const item of items) {
      const lines = d.splitTextToSize(sanitize(item), CONTENT_W - 5) as string[];
      for (let i = 0; i < lines.length; i++) {
        this.ensure(5.4);
        if (i === 0) {
          d.setFillColor(245, 158, 11);
          d.circle(M_LEFT + 1.1, this.y - 1.1, 0.9, 'F');
        }
        d.setTextColor(...INK);
        d.setFont('helvetica', 'normal');
        d.text(lines[i], M_LEFT + 5, this.y);
        this.y += 4.5;
      }
      this.y += 1.4;
    }
  }

  faqs(faqs: { q: string; a: string }[]) {
    const d = this.doc;
    for (const faq of faqs) {
      d.setFont('helvetica', 'bold');
      d.setFontSize(9);
      d.setTextColor(...INK);
      const qLines = d.splitTextToSize(`Q: ${sanitize(faq.q)}`, CONTENT_W) as string[];
      this.ensure(qLines.length * 4.4 + 12);
      d.text(qLines, M_LEFT, this.y);
      this.y += qLines.length * 4.4 + 1;

      d.setFont('helvetica', 'normal');
      d.setTextColor(...MUTED);
      const aLines = d.splitTextToSize(sanitize(faq.a), CONTENT_W - 2) as string[];
      for (const line of aLines) {
        this.ensure(5);
        d.text(line, M_LEFT + 2, this.y);
        this.y += 4.3;
      }
      this.y += 3.4;
    }
  }

  screenshot(path: string | undefined, caption: string | undefined) {
    if (!path) return;
    const img = this.images.get(screenshotSrc(path));
    if (!img) return;
    const d = this.doc;
    const w = CONTENT_W;
    const h = (w * 900) / 1440;
    // image + frame + caption line must stay together on one page
    this.ensure(h + 11);
    try {
      d.addImage(img.data, img.format, M_LEFT, this.y, w, h, undefined, 'FAST');
    } catch {
      return; // image problems must never break the manual
    }
    d.setDrawColor(...LINE);
    d.setLineWidth(0.3);
    d.rect(M_LEFT, this.y, w, h);
    // Figure caption — corporate-manual style, centered under the frame
    if (caption) {
      this.figures += 1;
      d.setFont('helvetica', 'italic');
      d.setFontSize(7.4);
      d.setTextColor(...MUTED);
      d.text(
        sanitize(`Figure ${this.figures} — ${caption}`),
        M_LEFT + w / 2,
        this.y + h + 3.4,
        { align: 'center' },
      );
    }
    this.y += h + (caption ? 9 : 4);
  }
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

function groupsForScope(scope: 'full' | 'portal', portal: string): ManualGroup[] {
  if (scope === 'portal') {
    const g = groupForPortal(portal);
    return g ? [g] : [];
  }
  return MANUAL_GROUPS;
}

function bufToBase64(bytes: Uint8Array): string {
  // Chunked so large screenshots never blow the argument-size limit
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadImage(path: string): Promise<{ data: string; format: 'PNG' | 'JPEG' } | null> {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const blob = await res.blob();
    const buf = new Uint8Array(await blob.arrayBuffer());
    const format = /jpe?g/i.test(blob.type) ? 'JPEG' : 'PNG';
    return { data: `data:${blob.type || 'image/png'};base64,${bufToBase64(buf)}`, format };
  } catch {
    return null;
  }
}

function drawCover(doc: jsPDF, scope: 'full' | 'portal', portal: string) {
  const groups = groupsForScope(scope, portal);
  const stats = manualStats();
  const myGroup = groupForPortal(portal);

  // Brand band
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, PAGE_W, 96, 'F');
  doc.setFillColor(6, 176, 122);
  doc.rect(0, 96, PAGE_W, 1.6, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(34);
  doc.text('iSusuPro', M_LEFT, 46);
  doc.setFontSize(19);
  doc.setFont('helvetica', 'normal');
  doc.text('User Manual', M_LEFT, 62);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(10);
  doc.text('Microfinance & Susu Platform — Ghana', M_LEFT, 72);

  let y = 118;
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const scopeLine = scope === 'portal' && myGroup
    ? `Prepared for the ${myGroup.title} — every page and button of your portal.`
    : 'The complete manual for all ten portals — customers, agents, treasurers and every staff role.';
  doc.text(doc.splitTextToSize(scopeLine, CONTENT_W) as string[], M_LEFT, y);
  y += 14;

  // Stats chips
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  const chips: string[] = [
    `${stats.groups} chapters`,
    `${stats.pages} documented pages`,
    `${stats.buttons} buttons explained`,
  ];
  let x = M_LEFT;
  for (const chip of chips) {
    const w = doc.getTextWidth(chip) + 10;
    doc.setFillColor(...SOFT_BG);
    doc.roundedRect(x, y - 5, w, 8, 1.6, 1.6, 'F');
    doc.text(chip, x + 5, y + 1.4);
    x += w + 5;
  }
  y += 20;

  // Chapter list
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('CHAPTERS', M_LEFT, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  for (const g of groups) {
    const line = doc.splitTextToSize(
      `${g.title} — ${g.subtitle} (${g.pages.length} pages)`,
      CONTENT_W,
    ) as string[];
    doc.text(line, M_LEFT, y);
    y += line.length * 4.6 + 1.6;
  }

  // Version + date footer
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Version ${MANUAL_VERSION} · ${MANUAL_UPDATED}`, M_LEFT, PAGE_H - 34);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK);
  doc.text('iSusuPro Ghana Ltd', M_LEFT, PAGE_H - 26);
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.text('Generated from the in-app Help & Manual — always current with your build.', M_LEFT, PAGE_H - 19);
}

function drawToc(doc: jsPDF, entries: { label: string; level: 0 | 1; page: number }[]): number {
  if (doc.getNumberOfPages() < 2) doc.addPage(); // mirror the cover so page numbers line up
  doc.setPage(2); // TOC starts right after the cover
  let y = M_TOP + 4;
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Contents', M_LEFT, y);
  y += 9;

  const dash = (doc as unknown as { setLineDashPattern?: (a: number[], p: number) => void }).setLineDashPattern;

  for (const entry of entries) {
    const rowH = entry.level === 0 ? 8.5 : 6;
    if (y + rowH > CONTENT_BOTTOM) {
      doc.addPage();
      y = M_TOP;
    }
    if (entry.level === 0) {
      y += 2.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...BRAND_DARK);
      doc.text(sanitize(entry.label), M_LEFT, y);
      const w = doc.getTextWidth(entry.label);
      if (dash) dash.call(doc, [], 0);
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.25);
      doc.line(M_LEFT + w + 3, y - 1, M_LEFT + CONTENT_W - 12, y - 1);
      doc.text(String(entry.page), M_LEFT + CONTENT_W, y, { align: 'right' });
      y += rowH;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      const label = sanitize(entry.label);
      doc.text(label, M_LEFT + 5, y);
      const w = doc.getTextWidth(label);
      if (dash) dash.call(doc, [0.4, 1.1], 0);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(M_LEFT + 5 + w + 3, y - 1, M_LEFT + CONTENT_W - 12, y - 1);
      if (dash) dash.call(doc, [], 0);
      doc.text(String(entry.page), M_LEFT + CONTENT_W, y, { align: 'right' });
      y += rowH;
    }
  }
  return doc.getNumberOfPages();
}

function renderBody(
  doc: jsPDF,
  groups: ManualGroup[],
  images: Map<string, { data: string; format: 'PNG' | 'JPEG' }>,
  entries: TocEntry[] | null,
) {
  const r = new BodyRenderer(doc, images, entries);
  for (const group of groups) {
    r.chapter(group.title, group.subtitle);
    for (const doc2 of group.pages) {
      r.docHeading(doc2.title, doc2.summary, group.title);
      // Every documented page shows the real screen it describes
      r.screenshot(doc2.screenshot, `${group.title}: ${doc2.title}`);
      r.paragraphs(doc2.overview);
      if (doc2.actions && doc2.actions.length > 0) {
        r.subHeading('Buttons & what they do');
        for (const a of doc2.actions) r.actionRow(a.label, a.description, a.variant ?? 'default');
      }
      if (doc2.tips && doc2.tips.length > 0) {
        r.subHeading('Tips');
        r.bullets(doc2.tips);
      }
      if (doc2.faqs && doc2.faqs.length > 0) {
        r.subHeading('Frequently asked');
        r.faqs(doc2.faqs);
      }
      r.y += 3;
    }
  }
}

function drawFooters(doc: jsPDF, total: number) {
  for (let p = 2; p <= total; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.25);
    doc.line(M_LEFT, PAGE_H - 10, PAGE_W - M_RIGHT, PAGE_H - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...MUTED);
    doc.text(`iSusuPro — User Manual v${MANUAL_VERSION}`, M_LEFT, PAGE_H - 5.5);
    doc.text(`Page ${p} of ${total}`, PAGE_W - M_RIGHT, PAGE_H - 5.5, { align: 'right' });
  }
}

/**
 * Build the manual PDF (does not trigger a download — used by tests and by
 * {@link exportManualPdf}).
 */
export async function buildManualPdf(options: ExportOptions): Promise<jsPDF> {
  const groups = groupsForScope(options.scope, options.portal);

  // Preload screenshots once so both layout passes are identical
  const images = new Map<string, { data: string; format: 'PNG' | 'JPEG' }>();
  const paths = new Set<string>();
  for (const g of groups) for (const p of g.pages) if (p.screenshot) paths.add(screenshotSrc(p.screenshot));
  await Promise.all([...paths].map(async (p) => {
    const img = await loadImage(p);
    if (img) images.set(p, img);
  }));

  // Pass 1: paginate the body on a scratch document, recording TOC entries
  const scratch = new jsPDF({ unit: 'mm', format: 'a4' });
  const entries: TocEntry[] = [];
  renderBody(scratch, groups, images, entries);

  // Pass 2: paginate the TOC alone on a scratch document to learn its length
  const tocScratch = new jsPDF({ unit: 'mm', format: 'a4' });
  const tocPages = Math.max(1, drawToc(tocScratch, entries.map((e) => ({ ...e }))) - 1);

  // Final assembly: cover + TOC + body.
  // The TOC is NOT pre-reserved: drawToc paginates itself with addPage(), and
  // since its rows are identical to the scratch pass, it lands on exactly
  // tocPages pages (2 .. 1+tocPages). Pre-reserving would leave blanks,
  // because addPage() appends at the end instead of moving to a reserved page.
  const final = new jsPDF({ unit: 'mm', format: 'a4' });
  drawCover(final, options.scope, options.portal);
  // Pass-1 pages are relative to a body that starts on page 2 (scratch page 1
  // mirrors the cover). The final body starts on page 2 + tocPages, so the
  // printed offset is exactly +tocPages.
  drawToc(final, entries.map((e) => ({ ...e, page: e.page + tocPages })));
  renderBody(final, groups, images, null);

  drawFooters(final, final.getNumberOfPages());
  return final;
}

/** Build and download the manual PDF in the browser. */
export async function exportManualPdf(options: ExportOptions): Promise<void> {
  const doc = await buildManualPdf(options);
  const suffix = options.scope === 'portal' ? `-${options.portal}` : '';
  doc.save(`iSusuPro-User-Manual-v${MANUAL_VERSION}${suffix}.pdf`);
}
