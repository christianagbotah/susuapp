import {exactPesewas,MAX_AMOUNT_P as MAX} from './money';
type Wallet={id:string;userId:string;type:string;currency:string;status:string;balanceP:number;user:{role:string}};
const minor=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;
export function checkedMainWalletMovement(wallets:Wallet[],userId:string,amount:number,direction:'debit'|'credit'){
 if(wallets.length!==1)throw Error('Exactly one main wallet required');
 if(direction!=='debit'&&direction!=='credit')throw Error('Invalid wallet movement direction');
 const w=wallets[0],amountP=exactPesewas(amount);
 if(w.userId!==userId||w.type!=='main'||w.currency!=='GHS'||w.status!=='active'||w.user.role!=='customer'||!minor(w.balanceP)||!w.id)throw Error('Wallet requires reconciliation');
 if(amountP===0)throw Error('Invalid movement precision or amount');
 const balanceAfterP=direction==='debit'?w.balanceP-amountP:w.balanceP+amountP;
 if(!minor(balanceAfterP))throw Error('Insufficient available balance or wallet limit');
 return {wallet:w,amountP,balanceAfterP};
}
