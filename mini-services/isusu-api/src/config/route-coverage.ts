/** Pure coverage gate. Records are obtained from the actual Nest controller
 * metadata at bootstrap, never supplied by a request or a client. */
export type RouteEvidence={controller:string;handler:string;path:unknown;method:unknown;
  publicKind:'login'|'health'|null;hasJwtGuard:boolean};
export function assertRouteCoverage(routes:readonly RouteEvidence[]){
 if(!Array.isArray(routes)||!routes.length)throw new Error('API route coverage unavailable');
 const seen=new Set<string>();
 let login=0,health=0,guarded=0;
 for(const r of routes){
  if(!r||typeof r.controller!=='string'||!r.controller||typeof r.handler!=='string'||!r.handler||
      typeof r.path!=='string'||typeof r.method!=='number'||!Number.isSafeInteger(r.method)||
      typeof r.hasJwtGuard!=='boolean')throw new Error('Unverified API route metadata');
  const key=r.controller+':'+r.handler;
  if(seen.has(key))throw new Error('Duplicate API route metadata');
  seen.add(key);
  if(r.publicKind==='login'){
    if(r.method!==1||r.path!=='auth/login'||r.hasJwtGuard)throw new Error('Unexpected login route');
    login++;
  }else if(r.publicKind==='health'){
    if(r.method!==0||r.path!=='health'||r.hasJwtGuard)throw new Error('Unexpected health route');
    health++;
  }else if(r.publicKind===null&&r.hasJwtGuard){
    guarded++;
  }else throw new Error('Protected API route missing subscription-aware authentication');
 }
 if(login!==1||health!==1||guarded<1)throw new Error('Incomplete API route inventory');
 return {total:routes.length,guarded,publicRoutes:2};
}
