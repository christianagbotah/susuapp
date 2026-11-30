import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Shield } from 'lucide-react';

export function GhanaCardVerification() {
  return <Card><CardHeader><CardTitle className="flex items-center gap-2"><Shield className="h-5 w-5" /> Identity verification</CardTitle><CardDescription>Verification is not enabled in this release.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm"><p role="status">Do not submit real Ghana Card numbers, images, selfies or next-of-kin details in the demo.</p><p>Identity verification requires an authorized provider, authenticated submission and independently reviewed evidence. Sample account labels are not evidence of identity verification.</p></CardContent></Card>;
}
