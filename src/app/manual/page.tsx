import type { Metadata } from 'next';
import { deploymentView } from '@/lib/deployment-view';

export const dynamic = 'force-dynamic';
import { ManualStandalone } from '@/components/pages/shared/manual-standalone';

export const metadata: Metadata = {
  title: 'User Manual · iSusuPro Ghana',
  description:
    'The complete iSusuPro user manual — every page and button of all ten portals, searchable, with screenshots and a downloadable PDF.',
};

/** /manual — the standalone manual tab (no app navigation). */
export default function ManualPage() {
  const view=deploymentView(process.env);
  if(view==='demo')return <ManualStandalone />;
  if(view==='unavailable')return <main className="p-8">Workspace unavailable.</main>;
  return <main className="min-h-screen bg-background p-6 text-foreground sm:p-10"><article className="mx-auto max-w-3xl space-y-6"><a className="text-sm font-medium underline" href="/">Back to your workspace</a><h1 className="text-2xl font-semibold">Institutional access guide</h1><section className="space-y-2"><h2 className="text-lg font-semibold">Sign in</h2><p>Use the mobile number and six-digit PIN registered by your institution administrator. Contact your administrator for enrollment or access assistance. Never share your PIN.</p></section><section className="space-y-2"><h2 className="text-lg font-semibold">Your account</h2><p>After signing in, your verified identity and available account records are displayed. Select Refresh evidence to retrieve updated records. Unavailable records are not represented as zero.</p></section><section className="space-y-2"><h2 className="text-lg font-semibold">Sign out</h2><p>Use Sign out to end your session. If server revocation cannot be confirmed, follow the on-screen notice and contact your administrator.</p></section><section className="space-y-2"><h2 className="text-lg font-semibold">Operational availability</h2><p>Financial and subscription operations remain unavailable until the institution has completed operational approval. Contact your administrator for the current scope.</p></section></article></main>;
}
