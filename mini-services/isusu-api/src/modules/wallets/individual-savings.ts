export const MAX_P=2147483647;
export function savingsMovement(mainBeforeP:number,savingsBeforeP:number,amountP:number,direction:'save'|'release'){
 if(![mainBeforeP,savingsBeforeP,amountP].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=MAX_P)||amountP===0||!['save','release'].includes(direction))throw Error('Invalid movement');
 const mainAfterP=mainBeforeP+(direction==='save'?-amountP:amountP),savingsAfterP=savingsBeforeP+(direction==='save'?amountP:-amountP);
 if([mainAfterP,savingsAfterP].some(x=>x<0||x>MAX_P))throw Error('Insufficient balance or wallet limit');
 return {mainBeforeP,savingsBeforeP,mainAfterP,savingsAfterP,amountP,direction};
}
