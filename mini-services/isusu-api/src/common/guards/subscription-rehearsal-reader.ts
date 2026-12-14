import {ExecutionContext,ForbiddenException,HttpException,ServiceUnavailableException} from '@nestjs/common';
import {PrismaClient} from '@prisma/client';
import {METHOD_METADATA,PATH_METADATA} from '@nestjs/common/constants';
import {moduleAllows} from '../../config/subscription-features';
import type {Boundary} from '../../config/institution-boundary';
import {subscriptionRehearsalConfig,evaluateSubscriptionRow,type BoundReaderConfig,type EntitlementRow} from '../../config/subscription-rehearsal';

let bound:{config:BoundReaderConfig;db:PrismaClient;highWater:number}|null=null;
let initialized=false;

/** Called during bootstrap only, after the dedicated domain DB proof. */
export function initializeSubscriptionRehearsal(boundary:Boundary,env:NodeJS.ProcessEnv){
 if(initialized)throw new Error('Subscription rehearsal already initialized');
 const config=subscriptionRehearsalConfig(boundary,env);
 if(config)bound={config,db:new PrismaClient({datasourceUrl:config.url,log:[]}),highWater:config.minimumRevision};
 initialized=true;
}

/** Invoked AFTER authentication. Does not grant actions, roles or financial
 * authority. The public synthetic demo remains unchanged. Billing is a separate
 * authenticated control-plane surface and is not exposed by this guard. */
async function readBoundSubscription(){
 if(!initialized)throw new ServiceUnavailableException('Subscription service not initialized');
 if(!bound)return null;
 const current=bound;
 const {tenant,hostname}=current.config;
 const startedAt=Date.now();
 let rows:EntitlementRow[];
 try{
   rows=await current.db.$transaction(async tx=>tx.$queryRaw<EntitlementRow[]>`
       SELECT product,tenant_id::text AS tenant,hostname,package,revision,state,
              starts_at AS "startsAt",paid_until AS "paidUntil",grace_until AS "graceUntil",
              modules,user_limit AS users,branch_limit AS branches
       FROM saas.read_bound_entitlement('isusupro',${tenant}::uuid,${hostname})
     `,{maxWait:2000,timeout:4000});
 }catch{throw new ServiceUnavailableException('Institution subscription could not be verified');}
 const result=evaluateSubscriptionRow(rows,{tenant,hostname,minimumRevision:current.highWater},startedAt,Date.now());
 if(result.revision!==undefined)current.highWater=Math.max(current.highWater,result.revision);
 return {result,row:rows[0]};
}

/** Authenticated administrator readback only; does not grant access to any module. */
export async function boundSubscriptionStatus(){
 const evidence=await readBoundSubscription();
 if(!evidence)return {state:'not_commissioned',access:'not_assessed'};
 const {result,row}=evidence;
 if(result.status===503)throw new ServiceUnavailableException('Institution subscription could not be verified');
 if(result.status===403)return {state:'not_authorized',access:'blocked'};
 return {state:result.status===402?'expired':row.state,access:result.status===402?'blocked':'eligible',package:row.package,revision:result.revision,paidUntil:row.paidUntil,graceUntil:row.graceUntil,userLimit:row.users,branchLimit:row.branches,modules:row.modules};
}

export async function assertBoundSubscription(context:ExecutionContext):Promise<void>{
 if(!initialized)throw new ServiceUnavailableException('Subscription service not initialized');
 // Exact guarded session termination and administrator status readback only.
 if(context.getClass().name==='AuthController'&&['logout','subscriptionStatus'].includes(context.getHandler().name))return;
 const evidence=await readBoundSubscription();
 if(!evidence)return;
 const {result,row}=evidence;
 if(result.status===402)throw new HttpException('Institution subscription required',402);
 if(result.status===503)throw new ServiceUnavailableException('Institution subscription could not be verified');
 if(result.status!==200)throw new ForbiddenException('Institution subscription not authorized');
 const normalize=(p:unknown)=>typeof p==='string'?p.replace(/^\/+|\/+$/g,''):null;
 const root=normalize(Reflect.getMetadata(PATH_METADATA,context.getClass()));
 const leaf=normalize(Reflect.getMetadata(PATH_METADATA,context.getHandler()));
 const method=Reflect.getMetadata(METHOD_METADATA,context.getHandler());
 if(!moduleAllows(row.modules,row.state,root,method,leaf))
   throw new ForbiddenException('Feature is not included in the current subscription');
}
