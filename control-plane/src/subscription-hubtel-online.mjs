// Hubtel Online Checkout, owner-uploaded contract dated 2026-10-12.
const origin='https://pay.hubtel.com';
const site='https://isusupro.lightworldtech.com/api/subscription/online';
const codes=new Set(['0000','0005','2001','4000','4070','4101','4103']);
const refPattern=/^ISU-SUB-[A-F0-9]{24}$/;
const idPattern=/^[A-Za-z0-9_-]{1,128}$/;
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:null;
const minor=v=>{if(typeof v!=='number'&&!(typeof v==='string'&&/^\d+(\.\d{1,2})?$/.test(v)))throw Error('Invalid amount');const p=Math.round(Number(v)*100);if(!Number.isSafeInteger(p)||p<0||Math.abs(Number(v)*100-p)>1e-7)throw Error('Invalid amount');return p;};
class OnlineError extends Error{constructor(http,code,reason){super('Online checkout requires review');this.diagnostic={http,code:codes.has(code)?code:null,reason};}}
export const onlineDiagnostic=e=>e instanceof OnlineError?{...e.diagnostic}:{http:null,code:null,reason:'unmatched_or_unavailable_evidence'};
export function onlineCheckout(config,fetcher=fetch,{purpose='owner_pilot'}={}){
 if(!['owner_pilot','commercial_subscription'].includes(purpose))throw Error('Unknown checkout purpose');
 const commercial=purpose==='commercial_subscription';
 const referencePattern=commercial?/^ISU-BIL-[A-F0-9]{24}$/:refPattern;
 const endpointBase=commercial?'https://isusupro.lightworldtech.com/api/subscription/billing':site;
 const validate=(r,p)=>{if(!referencePattern.test(r)||!Number.isSafeInteger(p)||p<=0||p>3000000)throw Error('Invalid payment identity');};
 const {mode,clientId,clientSecret,merchantAccountNumber}=config;
 if(mode!=='live'||![clientId,clientSecret].every(v=>typeof v==='string'&&v.trim()&&!/[\x00-\x1f\x7f]/.test(v))||clientId.includes(':')||!/^\d{3,32}$/.test(merchantAccountNumber))throw Error('Invalid dedicated live configuration');
 const headers={authorization:'Basic '+Buffer.from(clientId+':'+clientSecret).toString('base64'),accept:'application/json'};
 async function request(url,options){let res;try{res=await fetcher(url,{...options,headers:{...headers,...options.headers},redirect:'error',signal:AbortSignal.timeout(10000)});}catch(e){throw new OnlineError(null,null,e?.name==='TimeoutError'?'timeout':'transport_unavailable');}let root;try{root=obj(await res.json());}catch{}const code=root?.responseCode;if(!res.ok||code!=='0000'||!obj(root?.data))throw new OnlineError(res.status,code,res.status===403?'check_ip_or_permissions':res.status===401?'authentication_rejected':res.status===404?'not_found_unresolved':code==='4070'?'check_minimum_or_fees':code==='4000'?'validation_error':'provider_outcome_unverified');return root;}
 function checkoutUrl(raw,id,direct){if(typeof raw!=='string')throw Error('Missing checkout URL');const u=new URL(raw);if(u.origin!==origin||u.username||u.password||u.hash||u.search||u.pathname!=='/'+id+(direct?'/direct':''))throw Error('Untrusted checkout URL');return u.toString();}
 return {
  async initiate({reference,amountP}){validate(reference,amountP);const root=await request('https://payproxyapi.hubtel.com/items/initiate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({totalAmount:amountP/100,description:commercial?'iSusuPro software subscription':'iSusuPro owner acceptance test',callbackUrl:endpointBase+'/callback',returnUrl:endpointBase+'/return',cancellationUrl:endpointBase+'/cancel',merchantAccountNumber,clientReference:reference})});const d=root.data;if(root.status!=='Success'||d.clientReference!==reference||typeof d.checkoutId!=='string'||!idPattern.test(d.checkoutId))throw Error('Checkout identity mismatch');return {status:'checkout_ready',reference,checkoutId:d.checkoutId,url:checkoutUrl(d.checkoutUrl,d.checkoutId,false),directUrl:d.checkoutDirectUrl==null?null:checkoutUrl(d.checkoutDirectUrl,d.checkoutId,true)};},
  async lookup({reference,amountP}){validate(reference,amountP);const url=new URL('https://api-txnstatus.hubtel.com/transactions/'+merchantAccountNumber+'/status');url.searchParams.set('clientReference',reference);const {data:d}=await request(url,{method:'GET'});if(d.clientReference!==reference||typeof d.transactionId!=='string'||!idPattern.test(d.transactionId))throw Error('Unmatched transaction');for(const k of ['currencyCode','currencycode','CurrencyCode','currency','Currency'])if(d[k]!=null&&(typeof d[k]!=='string'||d[k].trim().toUpperCase()!=='GHS'))throw Error('Unmatched currency');if(d.status!=='Paid')return {status:'unverified',reference,providerStatus:['Unpaid','Refunded'].includes(d.status)?d.status:'unknown'};const gross=minor(d.amount),fee=minor(d.charges),net=minor(d.amountAfterCharges);if(gross!==fee+net||!(gross===amountP||(net===amountP&&fee>0)))throw Error('Unmatched settlement amount');if(typeof d.paymentMethod!=='string'||!/^[A-Za-z0-9 _-]{1,40}$/.test(d.paymentMethod))throw Error('Missing payment method evidence');return {status:'verified_payment',reference,amountP,transactionId:d.transactionId,grossP:gross,feeP:fee,netP:net,currency:'GHS',paymentMethod:d.paymentMethod};}
 };
}
