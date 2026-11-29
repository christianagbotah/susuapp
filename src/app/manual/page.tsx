import type { Metadata } from 'next';
import { ManualStandalone } from '@/components/pages/shared/manual-standalone';

export const metadata: Metadata = {
  title: 'User Manual · iSusuPro Ghana',
  description:
    'The complete iSusuPro user manual — every page and button of all ten portals, searchable, with screenshots and a downloadable PDF.',
};

/** /manual — the standalone manual tab (no app navigation). */
export default function ManualPage() {
  return <ManualStandalone />;
}
