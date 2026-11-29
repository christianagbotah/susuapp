import {regularPayroll} from './payroll-calculation';
export interface PensionStaff {id:string;staffCode:string;name:string;memberships:{memberId:string;effectiveMonth:string;provider:{id:string;name:string;schemeName:string;schemeReference:string}}[]}
export function draftPensionReport(period:string,staff:PensionStaff[],earnings:{staffId:string;basicP:number;cashAllowancesP:number}[]){
 if(!/^2026-(09|10|11|12)$/.test(period)||earnings.length<1||earnings.length>500)throw new RangeError('Unsupported period or roster size');
 if(new Set(earnings.map(e=>e.staffId)).size!==earnings.length)throw new RangeError('Duplicate staff in pay run');
 const byId=new Map(staff.map(s=>[s.id,s]));
 const rows=earnings.map(e=>{
  const s=byId.get(e.staffId);if(!s)throw new RangeError('Unknown payroll staff');
  const payroll=regularPayroll({period,basicP:e.basicP,cashAllowancesP:e.cashAllowancesP});
  const membership=s.memberships.filter(m=>m.effectiveMonth<=period).sort((a,b)=>b.effectiveMonth.localeCompare(a.effectiveMonth))[0]??null;
  return {staffId:s.id,staffCode:s.staffCode,name:s.name,membership,...payroll};
 });
 const providers=new Map<string,{provider:NonNullable<typeof rows[number]['membership']>['provider'];staffCount:number;tier2P:number}>();
 for(const r of rows){if(!r.membership)continue;const p=r.membership.provider;const g=providers.get(p.id)??{provider:p,staffCount:0,tier2P:0};g.staffCount++;g.tier2P+=r.tier2P;providers.set(p.id,g);}
 const missing=rows.filter(r=>!r.membership);
 const total=rows.reduce((s,r)=>s+r.tier2P,0),unassigned=missing.reduce((s,r)=>s+r.tier2P,0);
 return {period,status:'draft_not_approved',scope:'selected_staff_only',staffCount:rows.length,missingMembershipCount:missing.length,totalTier2P:total,unassignedTier2P:unassigned,providers:[...providers.values()],rows};
}
