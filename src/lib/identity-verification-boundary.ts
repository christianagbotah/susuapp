// All environments reject identity operations before reading any submitted personal data.
export function identityVerificationUnavailable(): Response {
  return Response.json({ success: false, error: 'Identity verification is not enabled for this release.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
