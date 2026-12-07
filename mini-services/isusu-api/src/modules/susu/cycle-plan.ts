/** Provisional equal-contribution rotating savings cycle. Draft only. */
export function planCycle(input:{members:string[];order:string[];memberCount:number;totalRounds:number;frequency:string;amountP:number;firstPeriod:string;periodsPerRound:number;today:string}){
 const {members,order,memberCount,totalRounds,frequency,amountP,firstPeriod,periodsPerRound,today}=input;
 const roster=new Set(members);
 if(roster.size!==members.length||roster.size<2||roster.size>100||roster.size!==memberCount||totalRounds!==roster.size||order.length!==roster.size||new Set(order).size!==roster.size||order.some(id=>!roster.has(id)))throw new RangeError('Roster and beneficiary order must match exactly');
 const step=frequency==='daily'?1:frequency==='weekly'?7:0;
 const first=new Date(firstPeriod+'T00:00:00Z');
 if(!step||!/^\d{4}-\d{2}-\d{2}$/.test(firstPeriod)||!Number.isFinite(first.getTime())||first.toISOString().slice(0,10)!==firstPeriod||firstPeriod<=today||(step===7&&first.getUTCDay()!==1))throw new RangeError('Future valid collection period required; weekly periods start Monday');
 if(!Number.isInteger(periodsPerRound)||periodsPerRound<1||periodsPerRound*totalRounds*step>366)throw new RangeError('Cycle must fit within 366 calendar days');
 const poolP=amountP*roster.size*periodsPerRound;
 if(!Number.isSafeInteger(amountP)||amountP<1||!Number.isSafeInteger(poolP)||poolP>2147483647)throw new RangeError('Invalid contribution amount or pool total');
 const dateAt=(i:number)=>new Date(first.getTime()+i*step*86400000).toISOString().slice(0,10);
 const rounds=order.map((beneficiaryId,i)=>({round:i+1,beneficiaryId,periods:Array.from({length:periodsPerRound},(_,j)=>dateAt(i*periodsPerRound+j)),expectedPoolP:poolP}));
 return {policy:'equal_fixed_rotation_draft_v1',authorization:'not_authorized',members:[...members].sort(),frequency,amountP,firstPeriod,periodsPerRound,rounds,totalExpectedP:poolP*totalRounds};
}

export type CycleSnapshot=ReturnType<typeof planCycle>;
export function reconcileCycleSnapshot(snapshot:CycleSnapshot,current:{members:string[];memberCount:number;totalRounds:number;frequency:string;amountP:number}){
 const rebuilt=planCycle({...current,order:snapshot.rounds.map(r=>r.beneficiaryId),firstPeriod:snapshot.firstPeriod,periodsPerRound:snapshot.periodsPerRound,today:'0000-01-01'});
 if(JSON.stringify(rebuilt)!==JSON.stringify(snapshot))throw new RangeError('Authorized cycle no longer matches group');
 return rebuilt;
}
export function scheduledRound(snapshot:CycleSnapshot,round:number,memberId?:string,periodKey?:string){
 const row=snapshot.rounds.find(r=>r.round===round);
 if(!row||memberId!==undefined&&!snapshot.members.includes(memberId)||periodKey!==undefined&&!row.periods.includes(periodKey))throw new RangeError('Outside authorized collection schedule');
 return row;
}
