// Server-owned loopback routing. Never derive a backend from a browser Host.
type BackendEnv={ISUSU_API_BASE?:string;ISUSU_INSTANCE_CODE?:string;NODE_ENV?:string};
export function backendBase(env:BackendEnv={ISUSU_API_BASE:process.env.ISUSU_API_BASE,ISUSU_INSTANCE_CODE:process.env.ISUSU_INSTANCE_CODE,NODE_ENV:process.env.NODE_ENV}):string{
 const value=env.ISUSU_API_BASE;
 if(value===undefined){
  if(env.ISUSU_INSTANCE_CODE!==undefined)throw Error('Explicit workspace backend required');
  return 'http://127.0.0.1:4000/api/v1';
 }
 const match=/^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/api\/v1$/.exec(value);
 if(!match||Number(match[1])>65535)throw Error('Invalid loopback backend configuration');
 if(env.ISUSU_INSTANCE_CODE!==undefined&&Number(match[1])===4000)throw Error('Dedicated workspace backend required');
 return value;
}
export function backendTarget(base:string,segments:string[],search:string):string{
 if(!Array.isArray(segments)||!segments.length||segments.length>24||segments.some(s=>typeof s!=='string'||s.length<1||s.length>256||s==='.'||s==='..'||/[\\/%\x00-\x1f\x7f]/.test(s)))throw Error('Invalid API path');
 return base+'/'+segments.map(encodeURIComponent).join('/')+(search.startsWith('?XTransformPort')?'':search);
}
