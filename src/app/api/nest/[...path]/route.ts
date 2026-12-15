import { ensureBackend, isBackendUp } from '@/lib/backend-manager';
import { backendBase, backendTarget } from '@/lib/backend-routing';
import { deploymentView, allowsInstitutionRequest,pilotEnrollmentEnabled,mfaRehearsalEnabled } from '@/lib/deployment-view';

export const dynamic = 'force-dynamic';

// Production proxies only to its configured loopback API; no child process startup.

type Ctx = { params: Promise<{ path: string[] }> };

async function proxy(request: Request, ctx: Ctx): Promise<Response> {
  const { path } = await ctx.params;
  // Defense in depth: dedicated pilot restrictions also apply on loopback,
  // independent of the public Nginx configuration.
  if (deploymentView(process.env)==='institution' && !allowsInstitutionRequest(request.method,path,pilotEnrollmentEnabled(process.env),mfaRehearsalEnabled(process.env))) return Response.json({message:'Financial and other mutations are not enabled for this institutional pilot'},{status:405,headers:{'Cache-Control':'no-store'}});
  if(deploymentView(process.env)==='institution'&&request.method==='GET'&&path.length===2&&path[0]==='users'&&path[1]==='pilot-enrollment'&&!pilotEnrollmentEnabled(process.env))return Response.json({enabled:false,scope:'internal_pilot_only',financialActivation:'disabled'},{headers:{'Cache-Control':'no-store'}});
  if(deploymentView(process.env)==='institution'&&request.method==='GET'&&path.join('/')==='auth/mfa/status'&&!mfaRehearsalEnabled(process.env))return Response.json({enabled:false,state:'not_configured'},{headers:{'Cache-Control':'no-store'}});
  const url = new URL(request.url);
  let base:string,target:string;
  try { base=backendBase(); } catch { return Response.json({message:'Backend configuration unavailable'},{status:503}); }
  try { target=backendTarget(base,path,url.search); } catch { return Response.json({message:'Invalid API path'},{status:400}); }
  if(process.env.NODE_ENV!=='production' && !(await isBackendUp(400))) await ensureBackend(25000);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const auth = request.headers.get('authorization');
  if (auth) headers.Authorization = auth;

  const init: RequestInit = {
    method: request.method,
    headers,
    cache: 'no-store',
    redirect: 'manual',
  };
  if (!['GET', 'HEAD'].includes(request.method)) {
    init.body = await request.text();
  }

  try {
    const res = await fetch(target, { ...init, signal: AbortSignal.timeout(15000) });
    if(res.status>=300&&res.status<400)throw Error('Unexpected backend redirect');
    const text = res.status===204||res.status===205?null:await res.text();
    return new Response(text, {
      status: res.status,
      headers: { 'Content-Type': res.headers.get('content-type') || 'application/json', 'Cache-Control':'no-store' },
    });
  } catch {
    return Response.json(
      { statusCode: 503, message: 'iSusuPro service is temporarily unavailable' },
      { status: 503 },
    );
  }
}

export async function GET(request: Request, ctx: Ctx) {
  return proxy(request, ctx);
}
export async function POST(request: Request, ctx: Ctx) {
  return proxy(request, ctx);
}
export async function PUT(request: Request, ctx: Ctx) {
  return proxy(request, ctx);
}
export async function PATCH(request: Request, ctx: Ctx) {
  return proxy(request, ctx);
}
export async function DELETE(request: Request, ctx: Ctx) {
  return proxy(request, ctx);
}
