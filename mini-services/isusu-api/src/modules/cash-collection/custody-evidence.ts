import {intakeDay} from './intake-reconciliation';
export const custodyKinds=['drawer_opening_count','drawer_closing_count','vault_count','drawer_to_vault_handoff','vault_to_drawer_handoff'] as const;
export type CustodyKind=typeof custodyKinds[number];
const max=2147483647;
type Terms={day:string;kind:CustodyKind;sourceReference:string;observedP:number;note:string};
function minor(n:number){return Number.isSafeInteger(n)&&n>=0&&n<=max;}
export function custodyTerms(input:Terms,now=new Date()){
 intakeDay(input.day,now);
 const sourceReference=input.sourceReference.trim().toUpperCase(),note=input.note.trim();
 if(!custodyKinds.includes(input.kind)||!minor(input.observedP)||!/^[-A-Z0-9_.]{3,100}$/.test(sourceReference)||note.length<5||note.length>500||input.kind.endsWith('_handoff')&&input.observedP===0)throw Error('Invalid physical custody evidence');
 return {day:input.day,kind:input.kind,sourceReference,observedP:input.observedP,note};
}
export function custodyDecision(observedP:number,countedP:number|null,decision:'compare'|'reject'){
 if(!minor(observedP)||!['compare','reject'].includes(decision))throw Error('Invalid recorded amount');
 if(decision==='reject'){if(countedP!==null)throw Error('Rejection must not imply an observed count');return {status:'rejected',countedP:null,varianceP:null} as const;}
 if(countedP===null||!minor(countedP))throw Error('Independent physical count required');
 const varianceP=countedP-observedP;return {status:varianceP===0?'matched':'exception',countedP,varianceP} as const;
}
