/**
 * User Manual content model.
 *
 * The same structured content powers three surfaces:
 *  1. the in-app Help & Manual page (navigation + full-text search),
 *  2. the AI Page Guide (per-page explanations, button-by-button),
 *  3. the downloadable PDF manual (jsPDF export).
 *
 * Keep every `action.label` matching the REAL button text in the UI so the
 * guide shows users exactly what they see on screen.
 */

export type GuideVariant = 'primary' | 'default' | 'outline' | 'ghost' | 'destructive';

/** A button / control on a page and what it does. */
export interface ManualAction {
  /** Exact label as shown on the button in the UI. */
  label: string;
  /** One or two sentences: what happens when the user taps it. */
  description: string;
  /** Visual replica style used by the AI Page Guide chips. */
  variant?: GuideVariant;
}

/** A frequently-asked question about the page. */
export interface ManualFaq {
  q: string;
  a: string;
}

/** One manual page — maps 1:1 to a page in one of the portals. */
export interface ManualDoc {
  /** Page id as used in the portal's nav config (e.g. 'loans', 'dashboard'). */
  id: string;
  /** Human title (matches the portal page title). */
  title: string;
  /** One-line summary shown in search results and the AI Page Guide. */
  summary: string;
  /** Paragraphs explaining what the page is about and how to use it. */
  overview: string[];
  /** The page's buttons/controls, documented one by one. */
  actions?: ManualAction[];
  /** Practical tips. */
  tips?: string[];
  /** FAQs. */
  faqs?: ManualFaq[];
  /** Optional screenshot served from /manual/* (dashboard pages). */
  screenshot?: string;
}

/** A group of manual pages: either "Getting Started" or one portal. */
export interface ManualGroup {
  /** 'getting-started' | portal id ('customer', 'agent', …). */
  id: string;
  /** Display title, e.g. 'Customer Portal'. */
  title: string;
  /** Who this group is for. */
  subtitle: string;
  /** Pages in navigation order (mirror the sidebar order). */
  pages: ManualDoc[];
}

export const MANUAL_VERSION = '1.1';
export const MANUAL_UPDATED = 'December 2026';
