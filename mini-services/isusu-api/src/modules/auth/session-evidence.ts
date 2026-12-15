export const MAX_ACTIVE_SESSIONS=200;
type LoginIdentity={id:string;phone:string;role:string;passwordHash:string|null};
export function sessionAdmission(verified:LoginIdentity,current:LoginIdentity|null,activeCount:number,expiresAt:Date,now:Date){
 if(!current||!verified.id||!verified.phone||!verified.role||!verified.passwordHash||
    current.id!==verified.id||current.phone!==verified.phone||current.role!==verified.role||current.passwordHash!==verified.passwordHash)return 'identity_changed';
 if(!Number.isFinite(+now)||!Number.isFinite(+expiresAt)||expiresAt<=now||!Number.isSafeInteger(activeCount)||activeCount<0)return 'invalid_evidence';
 return activeCount>=MAX_ACTIVE_SESSIONS?'capacity':'allowed';
}
type Session={id:string;userId:string;createdAt:Date;expiresAt:Date;revokedAt:Date|null};
export function activeSessionEvidence(rows:Session[],userId:string,currentId:string,now:Date){
 if(rows.length>MAX_ACTIVE_SESSIONS||!userId||!currentId||!Number.isFinite(+now))throw Error('Session evidence unavailable');
 const ids=new Set<string>();
 for(const r of rows){if(r.userId!==userId||!r.id||ids.has(r.id)||r.revokedAt||!Number.isFinite(+r.createdAt)||!Number.isFinite(+r.expiresAt)||r.createdAt>now||r.expiresAt<=now||r.expiresAt<=r.createdAt)throw Error('Invalid session evidence');ids.add(r.id);}
 if(!ids.has(currentId))throw Error('Current session inactive');
 return rows.map(r=>({id:r.id,createdAt:r.createdAt.toISOString(),expiresAt:r.expiresAt.toISOString(),current:r.id===currentId}));
}
