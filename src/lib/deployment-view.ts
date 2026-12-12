/** Runtime-only deployment selection. Do not use the Host header, URL or a
 * client-controlled switch to enable the sample-data application. */
export type DeploymentView = 'demo' | 'institution' | 'unavailable';
export function deploymentView(env: { NODE_ENV?: string; ISUSU_PREVIEW_MODE?: string; ISUSU_INSTANCE_CODE?: string }): DeploymentView {
  if (env.NODE_ENV === 'production' && env.ISUSU_PREVIEW_MODE !== '1') return 'unavailable';
  if (env.ISUSU_INSTANCE_CODE === undefined) return 'demo';
  return /^[a-z][a-z0-9_]{2,22}$/.test(env.ISUSU_INSTANCE_CODE) ? 'institution' : 'unavailable';
}

/** The dedicated pilot permits reads and only session lifecycle mutations. */
export function allowsInstitutionRequest(method:string,path:readonly string[]):boolean {
  if(method==='GET'||method==='HEAD')return true;
  return method==='POST'&&path.length===2&&path[0]==='auth'&&(path[1]==='login'||path[1]==='logout');
}
