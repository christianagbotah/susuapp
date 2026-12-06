import {INestApplication,RequestMethod} from '@nestjs/common';
import {GUARDS_METADATA,METHOD_METADATA,PATH_METADATA} from '@nestjs/common/constants';
import {MetadataScanner,ModulesContainer} from '@nestjs/core';
import {JwtAuthGuard} from './jwt-auth.guard';
import {AuthController} from '../../modules/auth/auth.controller';
import {HealthController} from '../../modules/health/health.controller';
import {requiredSoftwareFeature} from '../../config/subscription-features';
import {assertRouteCoverage,type RouteEvidence} from '../../config/route-coverage';

/** Check actual registered controllers before the server starts listening.
 * A renamed or newly added public endpoint must be explicitly reviewed.
 * Does not grant permission; normal actor/role guards still apply.
 */
export function auditRouteCoverage(app:INestApplication){
 const modules=app.get(ModulesContainer);
 const scanner=new MetadataScanner();
 const evidence:RouteEvidence[]=[];
 const normalize=(p:unknown)=>typeof p==='string'?p.replace(/^\/+|\/+$/g,''):null;
 for(const module of modules.values()){
  for(const wrapper of module.controllers.values()){
   const ctor=wrapper.metatype,instance=wrapper.instance;
   if(!ctor||!instance)throw new Error('Unverified API controller');
   const root=normalize(Reflect.getMetadata(PATH_METADATA,ctor));
   if(root===null)throw new Error('Unverified API controller path');
   const classGuards=Reflect.getMetadata(GUARDS_METADATA,ctor)??[];
   for(const handler of scanner.getAllMethodNames(Object.getPrototypeOf(instance))){
    const fn=instance[handler];
    const method=Reflect.getMetadata(METHOD_METADATA,fn);
    if(method===undefined)continue;
    const leaf=normalize(Reflect.getMetadata(PATH_METADATA,fn));
    if(leaf===null)throw new Error('Unverified API handler path');
    const path=[root,leaf].filter(Boolean).join('/');
    const guards=[...classGuards,...(Reflect.getMetadata(GUARDS_METADATA,fn)??[])];
    const publicKind=ctor===AuthController&&handler==='login'&&method===RequestMethod.POST?'login':
      ctor===HealthController&&handler==='check'&&method===RequestMethod.GET?'health':null;
    // Missing entitlement classifications are a release defect, not a tenant-only surprise.
    if(publicKind===null&&requiredSoftwareFeature(root,method,leaf)===null)throw new Error('Protected API route has no reviewed subscription feature: '+ctor.name+':'+handler);
    evidence.push({controller:ctor.name,handler,path,method,publicKind,hasJwtGuard:guards.includes(JwtAuthGuard)});
   }
  }
 }
 return assertRouteCoverage(evidence);
}
