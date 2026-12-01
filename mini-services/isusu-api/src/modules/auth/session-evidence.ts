type Session={id:string;userId:string;createdAt:Date;expiresAt:Date;revokedAt:Date|null};
export function activeSessionEvidence(rows:Session[],userId:string,currentId:string,now:Date){
 if(rows.length>200||!userId||!currentId||!Number.isFinite(+now))throw Error('Session evidence unavailable');
 const ids=new Set<string>();
 for(const r of rows){if(r.userId!==userId||!r.id||ids.has(r.id)||r.revokedAt||!Number.isFinite(+r.createdAt)||!Number.isFinite(+r.expiresAt)||r.createdAt>now||r.expiresAt<=now||r.expiresAt<=r.createdAt)throw Error('Invalid session evidence');ids.add(r.id);}
 if(!ids.has(currentId))throw Error('Current session inactive');
 return rows.map(r=>({id:r.id,createdAt:r.createdAt.toISOString(),expiresAt:r.expiresAt.toISOString(),current:r.id===currentId}));
}
