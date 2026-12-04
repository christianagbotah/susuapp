/** Production-only integrations stay fail-closed until their durable API slices pass release gates. */
const DISABLED_PRODUCTION_API_PATH = /^\/api\/(?:v1\/)?(?:payments|kyc|ai)(?:\/|$)/;

export function isDisabledProductionIntegrationPath(pathname: string): boolean {
  return DISABLED_PRODUCTION_API_PATH.test(pathname);
}
