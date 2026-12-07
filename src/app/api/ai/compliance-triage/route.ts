// Compliance evidence must be authenticated, source-linked and independently reviewed.
// Do not parse or transmit caller-supplied identity, alert or regulatory records.
export async function POST(){return Response.json({error:'AI compliance triage is disabled. Use recorded operational evidence; regulatory decisions require authorized review.'},{status:503,headers:{'Cache-Control':'no-store'}});}
