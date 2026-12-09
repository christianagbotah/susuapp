export const withdrawalChannels=['momo','bank'] as const;
export function withdrawalAmount(balanceP:number,amountP:number,channel:unknown){
 if(!withdrawalChannels.includes(channel as typeof withdrawalChannels[number])||![balanceP,amountP].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=2147483647)||amountP===0||amountP>balanceP)throw Error('Valid channel and sufficient recorded main wallet balance required');
 return amountP;
}
export function withdrawalDecision(status:string,decision:'reviewed'|'rejected',balanceP:number,amountP:number,channel:unknown){
 if(status!=='pending'||!['reviewed','rejected'].includes(decision))throw Error('Pending request required');
 if(decision==='reviewed')withdrawalAmount(balanceP,amountP,channel);
 return decision;
}
