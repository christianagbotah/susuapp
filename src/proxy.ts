import { NextResponse, type NextRequest } from 'next/server';
import { isDisabledProductionIntegrationPath } from './lib/production-route-guard';
import { deploymentView } from './lib/deployment-view';

// Explicit preview-only release boundary. A build is not a live financial service.
export function proxy(request: NextRequest) {
  if (process.env.NODE_ENV !== 'production') return NextResponse.next();
  if (process.env.ISUSU_PREVIEW_MODE !== '1') {
    return NextResponse.json({ error: 'This release is not authorized for production operation.' }, { status: 503 });
  }
  // Dedicated institutions must never expose public planning pages or
  // illustrative manual screenshots. Use the institution-specific guide.
  if (deploymentView(process.env) === 'institution') {
    const path=request.nextUrl.pathname;
    if(path==='/plans'||path.startsWith('/plans/')) {
      const url=request.nextUrl.clone();url.pathname='/';url.search='';
      return NextResponse.redirect(url,307);
    }
    if(path.startsWith('/manual/')) return new NextResponse(null,{status:404,headers:{'Cache-Control':'no-store'}});
  }
  if (isDisabledProductionIntegrationPath(request.nextUrl.pathname)) {
    return NextResponse.json({ error: 'This integration is not enabled for this release.' }, { status: 503 });
  }
  return NextResponse.next();
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
