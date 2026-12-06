export const refundReasons=['duplicate_collection','incorrect_amount','customer_request','service_issue'] as const;
export function refundCapacity(originalP:number,proposals:{amountP:number;status:string}[],requestedP:number){
 const minor=(n:number)=>Number.isSafeInteger(n)&&n>0&&n<=2147483647;
 if(!minor(originalP)||!minor(requestedP)||!Array.isArray(proposals)||proposals.length>500||proposals.some(p=>!minor(p.amountP)||!['pending','reviewed','rejected'].includes(p.status)))throw Error('Invalid refund evidence');
 const reservedP=proposals.filter(p=>p.status!=='rejected').reduce((sum,p)=>sum+p.amountP,0);
 if(reservedP>originalP||requestedP>originalP-reservedP)throw Error('Refund review amount exceeds unreserved original payment');
 return {originalP,reservedP,requestedP,remainingP:originalP-reservedP-requestedP,authorization:'not_authorized' as const};
}
