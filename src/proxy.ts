import { NextResponse, type NextRequest } from 'next/server';

// Production release boundary: integration routes remain unavailable until
// their authorization, persistence and reconciliation acceptance gates pass.
export function proxy(request: NextRequest) {
  if (process.env.NODE_ENV !== 'production') return NextResponse.next();
  return NextResponse.json({ error: 'This integration is not enabled for this release.' }, { status: 503 });
}
export const config = { matcher: ['/api/payments/:path*', '/api/kyc/:path*', '/api/ai/:path*'] };
