/** Independent, online-only customer QA client. No financial-write endpoints. */
export const origin='https://isusu-demo.lightworldtech.com';
export type Session={token:string;user:{id:string;name:string;role:'customer'}};
export type Wallet={id:string;type:string;balance:number};
export type Transaction={id:string;description:string;type:string;amount:number;status:string;reference:string;date:string};
export type Loan={id:string;type:string;amount:number;status:string};
export type Group={id:string;name:string;contributionAmount:number;contributionFrequency:string;currentRound:number;totalRounds:number;status:string};
export type Account={wallets:Wallet[];transactions:Transaction[];loans:Loan[];groups:Group[]};
export type Schedule={status:'unavailable';reason:string}|{status:'available';asOf:string;remainingP:number;arrearsP:number;installments:{number:number;dueDate:string;remainingP:number;status:string}[]};
export class ApiFailure extends Error {status:number;constructor(status:number,message:string){super(message);this.status=status;}}
export const shouldLockSession=(e:unknown):e is ApiFailure=>e instanceof ApiFailure&&[401,402,403].includes(e.status);
const record=(x:unknown):Record<string,unknown>=>{if(x===null||typeof x!=='object'||Array.isArray(x))throw new ApiFailure(0,'Unexpected server response');return x as Record<string,unknown>;};
const string=(x:unknown):string=>{if(typeof x!=='string'||!x.trim()||x.length>2000)throw new ApiFailure(0,'Unexpected server response');return x;};
const money=(x:unknown):number=>{if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>21474836.47||Math.abs(x*100-Math.round(x*100))>0.00001)throw new ApiFailure(0,'Invalid server amount');return x;};
const integer=(x:unknown):number=>{if(typeof x!=='number'||!Number.isSafeInteger(x)||x<0)throw new ApiFailure(0,'Invalid server value');return x;};
const rows=<T>(x:unknown,fn:(r:Record<string,unknown>)=>T,limit=500):T[]=>{if(!Array.isArray(x)||x.length>limit)throw new ApiFailure(0,'Unexpected server response');return x.map(v=>fn(record(v)));};
function own(r:Record<string,unknown>,key:string,id:string){if(r[key]!==id)throw new ApiFailure(403,'Account scope could not be verified');}
function cedi(r:Record<string,unknown>){if(r.currency!=='GHS')throw new ApiFailure(0,'Unexpected currency');}
async function request(path:string,token?:string,body?:object,fetcher:typeof fetch=fetch):Promise<unknown>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{const response=await fetcher(origin+'/api/nest'+path,{method:body?'POST':'GET',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal,cache:'no-store',redirect:'error'});
 if(!response.ok)throw new ApiFailure(response.status,response.status===401?'Session expired or invalid login':response.status===402?'Institution subscription required. Contact your institution administrator.':response.status===403?'Access not permitted':'Service unavailable');return await response.json();}catch(e){if(e instanceof ApiFailure)throw e;throw new ApiFailure(0,'Unable to confirm server response');}finally{clearTimeout(timer);}
}
export async function signIn(phone:string,pin:string,fetcher:typeof fetch=fetch):Promise<Session>{
 if(!/^[0-9+\s]{9,20}$/.test(phone)||!/^\d{4,6}$/.test(pin))throw new ApiFailure(400,'Enter a Ghana phone number and four-to-six digit PIN');
 const r=record(await request('/auth/login',undefined,{phone,pin},fetcher)),user=record(r.user),token=string(r.accessToken);
 if(r.tokenType!=='Bearer'||user.role!=='customer'){await signOut(token,fetcher);throw new ApiFailure(403,'This independent QA client supports customer accounts only');}
 return {token,user:{id:string(user.id),name:string(user.name),role:'customer'}};
}
export async function signOut(token:string,fetcher:typeof fetch=fetch):Promise<boolean>{try{const r=record(await request('/auth/logout',token,{},fetcher));return r.revoked===true;}catch{return false;}}
export async function loadAccount(session:Session,fetcher:typeof fetch=fetch):Promise<Account>{
 const {token,user}=session;const [w,t,l,g]=await Promise.all(['/wallets','/transactions?limit=30','/loans','/susu/groups'].map(p=>request(p,token,undefined,fetcher)));
 return {wallets:rows(w,r=>{own(r,'userId',user.id);cedi(r);return {id:string(r.id),type:string(r.type),balance:money(r.balance)};}),transactions:rows(t,r=>{own(r,'userId',user.id);cedi(r);return {id:string(r.id),description:string(r.description),type:string(r.type),amount:money(r.amount),status:string(r.status),reference:string(r.reference),date:string(r.date)};},30),loans:rows(l,r=>{own(r,'applicantId',user.id);return {id:string(r.id),type:string(r.type),amount:money(r.amount),status:string(r.status)};}),groups:rows(g,r=>{if(r.myRole!=='member')throw new ApiFailure(403,'Unexpected group membership role');return {id:string(r.id),name:string(r.name),contributionAmount:money(r.contributionAmount),contributionFrequency:string(r.contributionFrequency),currentRound:integer(r.currentRound),totalRounds:integer(r.totalRounds),status:string(r.status)};})};
}
export async function loadSchedule(session:Session,loanId:string,fetcher:typeof fetch=fetch):Promise<Schedule>{
 const r=record(await request('/loans/'+encodeURIComponent(loanId)+'/schedule',session.token,undefined,fetcher));if(r.loanId!==loanId)throw new ApiFailure(403,'Loan scope could not be verified');if(r.status==='unavailable')return {status:'unavailable',reason:string(r.reason)};if(r.status!=='available')throw new ApiFailure(0,'Unexpected schedule status');cedi(r);return {status:'available',asOf:string(r.asOf),remainingP:integer(r.remainingP),arrearsP:integer(r.arrearsP),installments:rows(r.installments,v=>({number:integer(v.number),dueDate:string(v.dueDate),remainingP:integer(v.remainingP),status:string(v.status)}),366)};
}
