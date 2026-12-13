import { AppLayout } from '@/components/layout/app-layout';
import { InstitutionPilot } from '@/components/pages/auth/institution-pilot';
import { deploymentView } from '@/lib/deployment-view';

// Resolve at request time: the same verified package serves separate deployments.
export const dynamic = 'force-dynamic';
export default function Home() {
  const view = deploymentView(process.env);
  if (view === 'institution') return <InstitutionPilot />;
  if (view === 'demo') return <AppLayout />;
  return <main className="mx-auto max-w-xl p-8"><h1 className="text-xl font-semibold">Workspace unavailable</h1><p>This deployment is not authorized.</p></main>;
}
