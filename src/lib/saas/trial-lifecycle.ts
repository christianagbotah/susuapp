import {features,plans,type Feature} from './catalog';

const duration=15*24*60*60*1000;
const softwareFeatures=features.filter(f=>f!=='custom_domain'&&f!=='client_hosting');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const hostname=/^[a-z][a-z0-9-]{1,21}[a-z0-9]-isusu\.lightworldtech\.com$/;

/** Must be obtained through an authenticated authoritative registry read, never
 * from cookies, request bodies, unsigned licence files or browser clocks.
 * No implementation here creates a user, charges a payment or posts money. */
export type VerifiedTrial = {
 tenant:string; hostname:string; product:'isusupro'; package:string;
 revision:number; state:'trial'; startsAt:number; expiresAt:number;
 observedAt:number; modules:readonly string[]; users:number; branches:number;
};
export type TrialContext = {
 tenant:string; hostname:string; minimumRevision:number; now:number;
 authenticated:boolean; owner:boolean; route:'business'|'billing'|'support';
 revoked:boolean;
};
export function privateTrialAccess(trial:VerifiedTrial|undefined,ctx:TrialContext) {
 const deny={access:'not_authorized' as const,allowed:false,status:403,features:[] as Feature[],authority:'policy_evaluation_only' as const};
 if(!trial||!ctx||ctx.authenticated!==true||typeof ctx.owner!=='boolean'||ctx.revoked!==false
    ||trial.product!=='isusupro'||trial.state!=='trial'||typeof ctx.tenant!=='string'||!uuid.test(ctx.tenant)
    ||typeof ctx.hostname!=='string'||!hostname.test(ctx.hostname)||ctx.hostname.includes('--')
    ||trial.tenant!==ctx.tenant||trial.hostname!==ctx.hostname
    ||!plans.some(p=>p.id===trial.package)
    ||![trial.startsAt,trial.expiresAt,trial.observedAt,ctx.now].every(v=>Number.isSafeInteger(v)&&v>=0)
    ||trial.expiresAt-trial.startsAt!==duration||ctx.now<trial.startsAt
    ||trial.observedAt>ctx.now||ctx.now-trial.observedAt>30000
    ||!Number.isSafeInteger(trial.revision)||trial.revision<1||!Number.isSafeInteger(ctx.minimumRevision)||ctx.minimumRevision<1
    ||trial.revision<ctx.minimumRevision
    ||![trial.users,trial.branches].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=1000000)
    ||!Array.isArray(trial.modules)||new Set(trial.modules).size!==trial.modules.length
    ||!softwareFeatures.every(f=>trial.modules.includes(f))
    ||trial.modules.some(m=>!softwareFeatures.includes(m as typeof softwareFeatures[number]))
    ||!['business','billing','support'].includes(ctx.route)) return deny;
 const expired=ctx.now>=trial.expiresAt;
 const allowed=expired?ctx.owner&&ctx.route!=='business':ctx.route==='business'||ctx.owner;
 return {access:expired?'billing_only' as const:'normal' as const,allowed,
   status:allowed?200:expired&&ctx.route==='business'?402:403,
   features:!expired&&allowed&&ctx.route==='business'?[...softwareFeatures]:[] as Feature[],
   expiresAt:trial.expiresAt,remainingSeconds:Math.max(0,Math.ceil((trial.expiresAt-ctx.now)/1000)),
   selectedPackage:trial.package,retainData:true,authority:'policy_evaluation_only' as const};
}
