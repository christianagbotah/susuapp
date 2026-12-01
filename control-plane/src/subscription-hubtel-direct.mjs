// Hubtel Direct Receive Money. No hosted checkout or paylink fallback.
// Contract: developers.hubtel.com/docs/api-documentation/payment-apis/direct-receive-money
export const momoChannels=Object.freeze(['mtn-gh','vodafone-gh','tigo-gh']);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:null;
const text=(v)=>typeof v==='string'&&v.trim()?v.trim():null;
const minor=v=>{if(typeof v!=='number'&&!(typeof v==='string'&&/^\d+(\.\d{1,2})?$/.test(v)))throw Error('Missing or invalid amount evidence');const p=Math.round(Number(v)*100);if(!Number.isSafeInteger(p)||p<0||Math.abs(Number(v)*100-p)>1e-7)throw Error('Invalid amount evidence');return p;};
const check=(reference,amountP)=>{if(!/^ISUSUB[A-F0-9]{24}$/.test(reference)||!Number.isSafeInteger(amountP)||amountP<=0||amountP>3000000)throw Error('Invalid direct payment identity');};
// Provider diagnostics are allowlisted; never expose raw messages, credentials, or request data.
const documentedCodes=new Set(['0000','0001','2001','4000','4070','4101','4103']);
const reasons={ '2001':'wallet_or_network_rejection', '4000':'request_validation', '4070':'minimum_amount_or_fee_configuration', '4101':'merchant_configuration_or_direct_receive_scope', '4103':'channel_permission' };
class DirectProviderError extends Error {
 constructor(http,code,reason){super('Direct provider outcome requires review');this.diagnostic={http,code:documentedCodes.has(code)?code:null,reason};}
}
export function directDiagnostic(error){return error instanceof DirectProviderError?{...error.diagnostic}:{http:null,code:null,reason:'unmatched_or_unavailable_evidence'};}
export function subscriptionHubtelDirect(config,fetcher=fetch){
 const {mode,clientId,clientSecret,merchantAccountNumber,callbackUrl}=config;
 if(mode!=='live'||![clientId,clientSecret].every(v=>typeof v==='string'&&v.trim()&&!/[\x00-\x1f\x7f]/.test(v))||clientId.includes(':')||!/^\d{3,32}$/.test(merchantAccountNumber)||callbackUrl!=='https://isusupro.lightworldtech.com/api/subscription/callback')throw Error('Invalid live direct collection configuration');
 const headers={authorization:'Basic '+Buffer.from(clientId+':'+clientSecret).toString('base64'),accept:'application/json'};
 async function call(url,options){let response;try{response=await fetcher(url,{...options,headers:{...headers,...options.headers},redirect:'error',signal:AbortSignal.timeout(10000)});}catch(e){throw new DirectProviderError(null,null,e?.name==='TimeoutError'?'request_timeout':'transport_unavailable');}let root;try{root=object(await response.json());}catch{}const code=root?.ResponseCode??root?.responseCode;if(!response.ok||reasons[code])throw new DirectProviderError(response.status,code,reasons[code]??(response.status===403?'forbidden_check_ip_or_permission':response.status===401?'authentication_rejected':'http_error'));if(!root)throw new DirectProviderError(response.status,null,'invalid_response');return root;}
 return {
  async initiate({reference,amountP,payerPhone,channel}){
   check(reference,amountP);if(!/^233\d{9}$/.test(payerPhone)||!momoChannels.includes(channel))throw Error('Verified mobile number and selected network required');
   const body={CustomerMsisdn:payerPhone,Channel:channel,Amount:amountP/100,PrimaryCallbackUrl:callbackUrl,Description:'iSusuPro owner acceptance test',ClientReference:reference};
   const root=await call('https://rmp.hubtel.com/merchantaccount/merchants/'+merchantAccountNumber+'/receive/mobilemoney',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
   const d=object(root.Data),id=text(d?.TransactionId);
   if(!['0001','0000'].includes(root.ResponseCode)||!d||d.ClientReference!==reference||minor(d.Amount)!==amountP||!id||id.length>200)throw Error('Direct payment initiation unverified');
   // Even 0000 at initiation cannot establish settlement in this pilot.
   return {status:'awaiting_confirmation',reference,transactionId:id};
  },
  async lookup({reference,amountP,transactionId}){
   check(reference,amountP);const url=new URL('https://api-txnstatus.hubtel.com/transactions/'+merchantAccountNumber+'/status');url.searchParams.set('clientReference',reference);
   const root=await call(url,{method:'GET'});const d=object(root.data);
   if(root.responseCode!=='0000'||!d||d.clientReference!==reference)throw Error('Unmatched status reference');
   const id=text(d.transactionId);if(!id||id.length>200||(transactionId&&id!==transactionId))throw Error('Unmatched provider transaction');
   for(const k of ['currencyCode','currencycode','CurrencyCode','currency','Currency'])if(d[k]!=null&&(typeof d[k]!=='string'||d[k].trim().toUpperCase()!=='GHS'))throw Error('Unmatched currency');
   if(d.status!=='Paid')return {status:'unverified',reference};
   if(typeof d.paymentMethod!=='string'||d.paymentMethod.toLowerCase()!=='mobilemoney')throw Error('Unmatched payment method');
   const gross=minor(d.amount),fee=minor(d.charges),net=minor(d.amountAfterCharges);
   if(gross!==fee+net||!(gross===amountP||(transactionId&&net===amountP&&fee>0)))throw Error('Unmatched direct payment amount or fees');
   return {status:'verified_payment',reference,amountP,transactionId:id,grossP:gross,feeP:fee,netP:net,currency:'GHS'};
  }
 };
}
