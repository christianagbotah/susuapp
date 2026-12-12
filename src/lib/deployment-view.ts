/** Runtime-only deployment selection. Do not use the Host header, URL or a
 * client-controlled switch to enable the sample-data application. */
export type DeploymentView = 'demo' | 'institution' | 'unavailable';
export function deploymentView(env: { NODE_ENV?: string; ISUSU_PREVIEW_MODE?: string; ISUSU_INSTANCE_CODE?: string }): DeploymentView {
  if (env.NODE_ENV === 'production' && env.ISUSU_PREVIEW_MODE !== '1') return 'unavailable';
  if (env.ISUSU_INSTANCE_CODE === undefined) return 'demo';
  return /^[a-z][a-z0-9_]{2,22}$/.test(env.ISUSU_INSTANCE_CODE) ? 'institution' : 'unavailable';
}
