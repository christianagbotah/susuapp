'use client';
import {useEffect,useRef,useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Card,CardHeader,CardTitle,CardContent} from '@/components/ui/card';
type Status={enabled:boolean;state:'not_configured'|'not_enrolled'|'pending'|'active';expiresAt?:string};
type Enrollment={enrollmentId:string;secretBase32:string;expiresAt:string};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function MfaSettings({load,mutate,onActivated}:{load:(path:string)=>Promise<unknown>;mutate:(path:string,body:Record<string,string>)=>Promise<unknown>;onActivated:(codes:string[])=>void}){
 const [status,setStatus]=useState<Status|null>(null),[setup,setSetup]=useState<Enrollment|null>(null);
 const [pin,setPin]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const loader=useRef(load),mounted=useRef(false),inFlight=useRef(false);loader.current=load;
 const refresh=async()=>{
  setMessage('');
  try{
   const v=await loader.current('/auth/mfa/status') as Partial<Status>;
   if(!v||typeof v.enabled!=='boolean'||!['not_configured','not_enrolled','pending','active'].includes(v.state??'')||v.enabled!==(v.state!=='not_configured')||
     v.state==='pending'&&(typeof v.expiresAt!=='string'||!Number.isFinite(Date.parse(v.expiresAt))))throw Error('Invalid status');
   if(mounted.current)setStatus(v as Status);
  }catch{if(mounted.current){setStatus(null);setMessage('Authenticator status unavailable. Refresh to retry.');}}
 };
 useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;};},[]);
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();if(inFlight.current||!/^\d{6}$/.test(pin)||setup&&!/^\d{6}$/.test(code))return;
  inFlight.current=true;setBusy(true);setMessage('');
  try{
   if(!setup){
    const v=await mutate('/auth/mfa/begin',{pin}) as Partial<Enrollment>;
    if(!v||typeof v.enrollmentId!=='string'||!uuid.test(v.enrollmentId)||typeof v.secretBase32!=='string'||!/^[A-Z2-7]{32}$/.test(v.secretBase32)||typeof v.expiresAt!=='string'||!Number.isFinite(Date.parse(v.expiresAt))||Date.parse(v.expiresAt)<=Date.now())throw Error('Unverified enrollment');
    if(mounted.current){setSetup(v as Enrollment);setStatus({enabled:true,state:'pending',expiresAt:v.expiresAt});}
   }else{
    const v=await mutate('/auth/mfa/confirm',{pin,enrollmentId:setup.enrollmentId,code}) as {enrollmentId?:unknown;requiresSignIn?:unknown;recoveryCodes?:unknown};
    if(v?.requiresSignIn!==true||v.enrollmentId!==setup.enrollmentId||!Array.isArray(v.recoveryCodes)||v.recoveryCodes.length!==10||new Set(v.recoveryCodes).size!==10||v.recoveryCodes.some(c=>typeof c!=='string'||!/^[A-Za-z0-9_-]{22}$/.test(c)))throw Error('Unverified confirmation');
    if(mounted.current)setSetup(null);
    onActivated(v.recoveryCodes);
   }
  }catch{if(mounted.current)setMessage('Authenticator operation not confirmed. Check the account status before retrying. If confirmation succeeded but the response was lost, sign in with your authenticator and contact your institution administrator about recovery codes.');}
  finally{inFlight.current=false;if(mounted.current){setPin('');setCode('');setBusy(false);}}
 };
 return <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-5"/>Two-step verification</CardTitle></CardHeader><CardContent className="space-y-4 text-sm">
 {status?.state==='active'?<p role="status">Authenticator active. Sign-in requires your PIN and a current authenticator or unused recovery code.</p>:status?.enabled===false?<p role="status" className="text-muted-foreground">Authenticator enrollment has not been commissioned for this institution.</p>:status?.state==='pending'&&!setup?<p role="status">An earlier setup is pending. If its setup key is no longer available, refresh after its expiry at {new Date(status.expiresAt!).toLocaleString('en-GH',{timeZone:'Africa/Accra'})} GMT.</p>:null}
 {status?.enabled&&(status.state==='not_enrolled'||setup)&&<form onSubmit={submit} className="space-y-3">
  {setup?<div className="rounded-lg border p-3 space-y-2"><p>In your authenticator app, add an account using a setup key, time-based mode, 30-second period and six digits.</p><p className="font-mono break-all select-all">{setup.secretBase32}</p><p className="text-muted-foreground">Do not share this private setup key. Expires {new Date(setup.expiresAt).toLocaleString('en-GH',{timeZone:'Africa/Accra'})} GMT.</p><Label htmlFor="mfa-confirm-code">Authenticator code</Label><Input id="mfa-confirm-code" type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} required/></div>:<p>Add a time-based authenticator to protect your institutional account. You will be signed out after confirmation and shown recovery codes once.</p>}
  <div className="space-y-2"><Label htmlFor="mfa-current-pin">Current six-digit PIN</Label><Input id="mfa-current-pin" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,6))} required/></div>
  <Button type="submit" disabled={busy||pin.length!==6||!!setup&&code.length!==6}>{setup?'Confirm authenticator':'Begin authenticator setup'}</Button>
 </form>}
 {!setup&&<Button variant="outline" disabled={busy} onClick={()=>void refresh()}>Refresh security status</Button>}
 {message&&<p role="alert" className="text-muted-foreground">{message}</p>}
 </CardContent></Card>;
}
