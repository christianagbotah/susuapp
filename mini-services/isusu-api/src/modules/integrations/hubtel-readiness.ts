import {lstatSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
/** Credential-slot inventory only. Never reads credential contents or contacts Hubtel. */
export const hubtelSlots={
 collection:['hubtel-collection-api-id','hubtel-collection-api-key','hubtel-collection-account'],
 disbursement:['hubtel-disbursement-api-id','hubtel-disbursement-api-key','hubtel-disbursement-account'],
 sms:['hubtel-sms-client-id','hubtel-sms-client-secret','hubtel-sms-sender-id'],
} as const;
export type Slot=typeof hubtelSlots[keyof typeof hubtelSlots][number];
export function hubtelReadiness(present:(slot:Slot)=>boolean){
 const group=(slots:readonly Slot[])=>{const fields=slots.map(slot=>({slot,provisioned:present(slot)===true}));return {fields,provisioned:fields.every(f=>f.provisioned),verification:'not_verified' as const,activation:'disabled' as const};};
 return {provider:'hubtel',collection:group(hubtelSlots.collection),disbursement:group(hubtelSlots.disbursement),sms:group(hubtelSlots.sms),authorization:'not_authorized' as const,credentialEntry:'locked' as const,limitations:['Provisioned means a protected credential slot exists; it does not prove valid credentials or merchant permission.','No provider request, payment or message has been sent.']};
}

/** Metadata-only. Reject unsafe ownership/permissions, symlinks and empty or oversized slots. */
export function protectedSlotPresent(dir:string|undefined,slot:Slot,uid:number|undefined=process.getuid?.()){
 if(!dir||!isAbsolute(dir)||uid===undefined||!Object.values(hubtelSlots).flat().includes(slot))return false;
 try{const parent=lstatSync(dir);if(!parent.isDirectory()||parent.isSymbolicLink()||(parent.mode&0o077)!==0||![0,uid].includes(parent.uid))return false;const stat=lstatSync(join(dir,slot));return stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size>0&&stat.size<=4096&&(stat.mode&0o077)===0&&(stat.mode&0o400)!==0&&[0,uid].includes(stat.uid);}catch{return false;}
}
