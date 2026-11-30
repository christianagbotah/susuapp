import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
// Legacy JSON credential storage is not an authorized secret-management service.
// Reject before parsing any body; no masked credential or fabricated live status.
function disabled(){return NextResponse.json({error:'Payment configuration is not authorized in this release.'},{status:503,headers:{'Cache-Control':'no-store'}});}
export async function GET(){return disabled();}
export async function POST(){return disabled();}
