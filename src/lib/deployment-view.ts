/** Runtime-only deployment selection. Do not use the Host header, URL or a
 * client-controlled switch to enable the sample-data application. */
export type DeploymentView = 'demo' | 'institution' | 'unavailable';
export function deploymentView(env: { NODE_ENV?: string; ISUSU_PREVIEW_MODE?: string; ISUSU_INSTANCE_CODE?: string }): DeploymentView {
  if (env.NODE_ENV === 'production' && env.ISUSU_PREVIEW_MODE !== '1') return 'unavailable';
  if (env.ISUSU_INSTANCE_CODE === undefined) return 'demo';
  return /^[a-z][a-z0-9_]{2,22}$/.test(env.ISUSU_INSTANCE_CODE) ? 'institution' : 'unavailable';
}

/** Enrollment remains disabled unless this exact private pilot opts in. */
export function pilotEnrollmentEnabled(env:{NODE_ENV?:string;ISUSU_PREVIEW_MODE?:string;ISUSU_INSTANCE_CODE?:string;ISUSU_PILOT_ENROLLMENT?:string}):boolean{return env.NODE_ENV==='production'&&env.ISUSU_PREVIEW_MODE==='1'&&env.ISUSU_INSTANCE_CODE==='lightworld_pilot'&&env.ISUSU_PILOT_ENROLLMENT==='1';}
export function mfaRehearsalEnabled(env:{NODE_ENV?:string;ISUSU_PREVIEW_MODE?:string;ISUSU_INSTANCE_CODE?:string;ISUSU_MFA_REHEARSAL?:string}):boolean{return deploymentView(env)==='institution'&&env.NODE_ENV==='production'&&env.ISUSU_MFA_REHEARSAL==='1';}
export function allowsInstitutionRequest(method:string,path:readonly string[],enrollment=false,mfa=false):boolean {
  if(method==='GET'||method==='HEAD')return true;
  if(mfa&&method==='POST'&&path.length===3&&path[0]==='auth'&&path[1]==='mfa'&&['begin','confirm'].includes(path[2]))return true;
  if(enrollment&&method==='POST'&&path.length===2&&path[0]==='users'&&path[1]==='pilot-enrollment')return true;
  return method==='POST'&&path.length===2&&path[0]==='auth'&&(path[1]==='login'||path[1]==='logout');
}
