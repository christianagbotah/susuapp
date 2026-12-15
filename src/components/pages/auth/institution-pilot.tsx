'use client';

import { useEffect, useRef, useState } from 'react';
import { Building2, ShieldCheck, LogOut, RefreshCw, LockKeyhole, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InstitutionPortal } from './institution-portal';

type Profile = { id:string; name:string; role:string; branch?:string };
type Directory = { count:number; hasMore:boolean; asOf:string };
type Review = { count:number; unknown:number; asOf:string };
type License={state:'not_commissioned'|'not_authorized'|'trial'|'paid'|'expired';access:'not_assessed'|'blocked'|'eligible';package?:string;graceUntil?:string};
type Readings = { directory:Directory|null; review:Review|null; sessionCount:number|null; license:License|null };
const blank:Readings={directory:null,review:null,sessionCount:null,license:null};
const roleNames = new Set(['admin','customer','agent','treasurer','branch_manager','loan_officer','teller','field_supervisor','accountant','compliance_officer']);
const validCount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const validDate=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function profileOf(value:unknown):Profile {
  const v=value as Partial<Profile>|null;
  if(!v||typeof v.id!=='string'||!v.id||typeof v.name!=='string'||!v.name||typeof v.role!=='string'||!roleNames.has(v.role))throw Error('Unverified profile');
  return {id:v.id,name:v.name,role:v.role,branch:typeof v.branch==='string'?v.branch:undefined};
}
async function request(path:string,token?:string,body?:Record<string,string>):Promise<unknown>{
  const headers:Record<string,string>={Accept:'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  if(body!==undefined)headers['Content-Type']='application/json';
  const response=await fetch('/api/nest'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok){
    const v=await response.json().catch(()=>null) as {message?:unknown}|null;
    const factorRequired=response.status===401&&(v?.message==='Authenticator or recovery code required'||v?.message==='Invalid authenticator or recovery code');
    throw Object.assign(Error('Request not accepted'),{status:response.status,factorRequired});
  }
  return response.json();
}
function directoryOf(value:unknown):Directory{
  const v=value as {scope?:unknown;rows?:unknown;hasMore?:unknown;asOf?:unknown}|null;
  if(!v||v.scope!=='recorded_account_directory_only'||!Array.isArray(v.rows)||v.rows.length>200||typeof v.hasMore!=='boolean'||!validDate(v.asOf))throw Error('Directory unverified');
  return {count:v.rows.length,hasMore:v.hasMore,asOf:v.asOf};
}
function reviewOf(value:unknown):Review{
  const v=value as {scope?:unknown;families?:unknown;asOf?:unknown}|null;
  if(!v||v.scope!=='recorded_operational_review_counts_only'||!Array.isArray(v.families)||v.families.length!==7||!validDate(v.asOf))throw Error('Review evidence unverified');
  let count=0,unknown=0;const names=new Set<string>();
  for(const f of v.families){if(!f||typeof f.family!=='string'||names.has(f.family)||!validCount(f.total)||!validCount(f.unknown)||f.unknown>f.total)throw Error('Invalid review count');names.add(f.family);count+=f.total;unknown+=f.unknown;}
  if(!validCount(count)||!validCount(unknown))throw Error('Invalid totals');
  return {count,unknown,asOf:v.asOf};
}
function sessionCountOf(value:unknown):number{
  const v=value as {sessions?:unknown}|null;
  if(!v||!Array.isArray(v.sessions)||v.sessions.length>200||v.sessions.filter(s=>s&&s.current===true).length!==1||v.sessions.some(s=>!s||typeof s.id!=='string'||typeof s.current!=='boolean'))throw Error('Session evidence unverified');
  return v.sessions.length;
}
function licenseOf(value:unknown):License{
 const v=value as Partial<License>|null;
 if(!v||!['not_commissioned','not_authorized','trial','paid','expired'].includes(v.state??''))throw Error('Invalid subscription evidence');
 const expected=v.state==='not_commissioned'?'not_assessed':v.state==='not_authorized'||v.state==='expired'?'blocked':'eligible';
 if(v.access!==expected)throw Error('Invalid subscription access');
 if(['trial','paid','expired'].includes(v.state!)&&(typeof v.package!=='string'||!validDate(v.graceUntil)))throw Error('Invalid subscription period');
 return {state:v.state!,access:v.access,package:v.package,graceUntil:v.graceUntil};
}
const roleLabel=(role:string)=>role.replaceAll('_',' ');

/** Dedicated pilot only. No sample stores, persisted bearer token, simulated
 * login, fabricated recovery notice, or financial mutation controls. */
export function InstitutionPilot(){
  const [phone,setPhone]=useState(''),[pin,setPin]=useState(''),[showPin,setShowPin]=useState(false);
  const [showFactor,setShowFactor]=useState(false),[factorKind,setFactorKind]=useState<'totp'|'recovery'>('totp'),[factorCode,setFactorCode]=useState('');
  const [recoveryCodes,setRecoveryCodes]=useState<string[]|null>(null);
  const [profile,setProfile]=useState<Profile|null>(null),[readings,setReadings]=useState<Readings>(blank);
  const [blockedLicense,setBlockedLicense]=useState<License|null>(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[loading,setLoading]=useState(false);
  const token=useRef<string|null>(null),generation=useRef(0),inFlight=useRef(false);
  useEffect(()=>()=>{generation.current++;token.current=null;},[]);
  const clear=()=>{generation.current++;token.current=null;setProfile(null);setBlockedLicense(null);setReadings(blank);setPin('');setShowPin(false);setShowFactor(false);setFactorKind('totp');setFactorCode('');setLoading(false);};
  const refresh=async(p:Profile,key:string)=>{
    const g=++generation.current;
    setLoading(true);setReadings(blank);
    try{
      const current=profileOf(await request('/auth/me',key));
      if(current.id!==p.id||current.role!==p.role)throw Error('Session identity changed');
      const settled=await Promise.allSettled([
        p.role==='admin'?request('/users/directory?limit=200',key).then(directoryOf):Promise.resolve(null),
        p.role==='admin'?request('/audit/control-review-summary',key).then(reviewOf):Promise.resolve(null),
        request('/auth/sessions',key).then(sessionCountOf),
        p.role==='admin'?request('/auth/subscription-status',key).then(licenseOf):Promise.resolve(null),
      ]);
      if(g!==generation.current||token.current!==key)return;
      if(settled.some(v=>v.status==='rejected'&&(v.reason as {status?:number})?.status===401)){clear();setMessage('Your session has expired. Please sign in again.');return;}
      setReadings({directory:settled[0].status==='fulfilled'?settled[0].value:null,review:settled[1].status==='fulfilled'?settled[1].value:null,sessionCount:settled[2].status==='fulfilled'?settled[2].value:null,license:settled[3].status==='fulfilled'?settled[3].value:null});
    }catch{if(g===generation.current&&token.current===key){clear();setMessage('Your session could not be verified. Please sign in again.');}}
    finally{if(g===generation.current)setLoading(false);}
  };
  const signIn=async(e:React.FormEvent)=>{
    e.preventDefault();if(inFlight.current)return;
    const normalized=phone.length===9?'0'+phone:phone;
    if(!/^0\d{9}$/.test(normalized)||!/^\d{6}$/.test(pin)||showFactor&&!(factorKind==='totp'?/^\d{6}$/:/^[A-Za-z0-9_-]{22}$/).test(factorCode))return;
    inFlight.current=true;setBusy(true);setMessage('');let pending:string|undefined;
    try{
      const result=await request('/auth/login',undefined,{phone:normalized,pin,...(showFactor?{factorKind,factorCode}:{})}) as {accessToken?:unknown;user?:unknown};
      if(typeof result?.accessToken!=='string'||result.accessToken.length<30||result.accessToken.length>8192)throw Error('Invalid session');
      pending=result.accessToken;const advertised=profileOf(result.user);let p:Profile;
      try{p=profileOf(await request('/auth/me',pending));}
      catch(e){
        if(advertised.role!=='admin'||![402,403].includes((e as {status?:number})?.status??0))throw e;
        const status=licenseOf(await request('/auth/subscription-status',pending));
        if(status.access!=='blocked')throw e;
        token.current=pending;pending=undefined;setPin('');setShowPin(false);setFactorCode('');setBlockedLicense(status);return;
      }
      if(p.id!==advertised.id||p.role!==advertised.role)throw Error('Session identity mismatch');
      token.current=pending;pending=undefined;setPin('');setShowPin(false);setFactorCode('');setProfile(p);await refresh(p,token.current);
    }catch(error){
      if(pending)try{await request('/auth/logout',pending,{});}catch{}
      clear();const status=(error as {status?:number})?.status;
      const needsFactor=(error as {factorRequired?:boolean})?.factorRequired===true;
      if(needsFactor)setShowFactor(true);
      setMessage(needsFactor?'Enter your PIN and a current authenticator or unused recovery code.':status===401?'Invalid phone number or PIN.':status===429?'Too many attempts. Please try again later.':'Sign-in could not be verified. Please retry.');
    }finally{inFlight.current=false;setBusy(false);}
  };
  const signOut=async()=>{
    if(inFlight.current)return;inFlight.current=true;setBusy(true);const key=token.current;clear();setMessage('');
    try{if(key){const result=await request('/auth/logout',key,{}) as {revoked?:boolean};if(result.revoked!==true)throw Error('Revocation unverified');}}
    catch{setMessage('Signed out locally. Server session revocation could not be confirmed.');}
    finally{inFlight.current=false;setBusy(false);}
  };
  const info=(value:number|null)=>loading?'Loading…':value===null?'Unavailable':String(value);
  if(recoveryCodes)return <main className="mx-auto max-w-xl space-y-4 p-6"><Card><CardHeader><CardTitle>Save your recovery codes</CardTitle></CardHeader><CardContent className="space-y-4"><p role="status">Your authenticator is active and your previous sessions have been revoked.</p><p className="text-sm">Store these codes securely and separately from your PIN. Each code can be used once, with your PIN. They are displayed only now.</p><div className="grid gap-2 sm:grid-cols-2 rounded-lg border p-3 font-mono text-sm">{recoveryCodes.map(code=><p key={code} className="break-all select-all">{code}</p>)}</div><Button onClick={()=>{setRecoveryCodes(null);setShowFactor(true);setMessage('Sign in with your PIN and authenticator.');}}>I have saved my recovery codes</Button></CardContent></Card></main>;
  if(blockedLicense)return <main className="mx-auto max-w-xl space-y-4 p-6"><Card><CardHeader><CardTitle>Institution subscription required</CardTitle></CardHeader><CardContent className="space-y-3"><p role="alert">Your institutional business modules are locked.</p><p>Status: {blockedLicense.state.replaceAll('_',' ')}</p>{blockedLicense.package&&<p>Package: {blockedLicense.package}</p>}{blockedLicense.graceUntil&&<p>Access ended: {new Date(blockedLicense.graceUntil).toLocaleString('en-GH',{timeZone:'Africa/Accra'})} GMT</p>}<p className="text-sm text-muted-foreground">Contact your subscription administrator. No payment or renewal has been assumed.</p><Button variant="outline" disabled={busy} onClick={signOut}>Sign out</Button></CardContent></Card>{message&&<p role="alert">{message}</p>}</main>;
  if(profile)return <InstitutionPortal profile={profile} busy={busy} onSignOut={signOut} onMfaActivated={codes=>{clear();setRecoveryCodes(codes);}} mutate={async(path,body)=>{const key=token.current;if(!key||!((profile.role==='admin'&&path==='/users/pilot-enrollment')||['/auth/mfa/begin','/auth/mfa/confirm'].includes(path)))throw Error('Enrollment not authorized');const data=await request(path,key,body);if(token.current!==key)throw Error('Session changed');return data;}} load={async(path)=>{const key=token.current;if(!key)throw Error('No session');try{const data=await request(path,key);if(token.current!==key)throw Error('Session changed');return data;}catch(e){if((e as {status?:number})?.status===401&&token.current===key){clear();setMessage('Your session has expired. Please sign in again.');}throw e;}}}>
          <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle role="heading" aria-level={2}>Authenticated workspace</CardTitle><p className="mt-1 text-sm text-muted-foreground">Signed in as {profile.name} · {roleLabel(profile.role)}</p>{profile.branch&&<p className="text-sm text-muted-foreground">{profile.branch}</p>}</div></CardHeader></Card>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Recorded evidence</h2><Button variant="outline" disabled={loading||busy} onClick={()=>{if(token.current)void refresh(profile,token.current);}}><RefreshCw className="mr-2 h-4 w-4"/>Refresh evidence</Button></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card><CardHeader><CardTitle className="text-base">Active sessions</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{info(readings.sessionCount)}</p><p className="mt-2 text-xs text-muted-foreground">Verified sessions for this account only.</p></CardContent></Card>
        {profile.role==='admin'&&<><Card><CardHeader><CardTitle className="text-base">Accounts in directory</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{info(readings.directory?.count??null)}{readings.directory?.hasMore?'+':''}</p><p className="mt-2 text-xs text-muted-foreground">Loaded records, not a certified institution-wide total.</p></CardContent></Card><Card><CardHeader><CardTitle className="text-base">Operational review records</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{info(readings.review?.count??null)}</p><p className="mt-2 text-xs text-muted-foreground">{readings.review?readings.review.unknown+' unclassified records':'No verified review evidence loaded.'} Not a financial balance.</p></CardContent></Card></>}
      </div>
      {profile.role==='admin'&&<Card><CardHeader><CardTitle className="text-base">Subscription and licensing</CardTitle></CardHeader><CardContent className="space-y-2 text-sm"><p>{loading?'Loading…':readings.license?readings.license.state.replaceAll('_',' '):'Verification unavailable'}</p>{readings.license?.package&&<p>Package: {readings.license.package}</p>}{readings.license?.graceUntil&&<p>Access until: {new Date(readings.license.graceUntil).toLocaleString('en-GH',{timeZone:'Africa/Accra'})} GMT</p>}<p className="text-muted-foreground">This reflects the bound subscription record only; it does not grant financial authority.</p></CardContent></Card>}
      <p className="text-sm text-muted-foreground">Only verified institutional records are displayed. Financial operations require separate authorization.</p>

  </InstitutionPortal>;
  return <main className="min-h-screen bg-muted/30 px-4 py-8 sm:px-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-700 p-3 text-white"><Building2 className="h-6 w-6"/></div><div><h1 className="text-xl font-semibold">iSusuPro</h1><p className="text-sm text-muted-foreground">Institutional workspace</p></div></div><div className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><ShieldCheck className="h-4 w-4"/>Secure sign-in</div></header>
      <div role="note" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">Your institution is awaiting operational approval. Financial operations are currently unavailable. Sign in using your registered account.</div>
      <Card className="mx-auto max-w-md"><CardHeader><CardTitle role="heading" aria-level={2}>Sign in to your institution</CardTitle></CardHeader><CardContent><form onSubmit={signIn} className="space-y-4"><div className="space-y-2"><Label htmlFor="pilot-phone">Ghana mobile number</Label><Input id="pilot-phone" type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,'').slice(0,10))} required/></div><div className="space-y-2"><Label htmlFor="pilot-pin">Six-digit PIN</Label><div className="flex gap-2"><Input id="pilot-pin" type={showPin?'text':'password'} inputMode="numeric" autoComplete="off" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,6))} required/><Button type="button" variant="outline" aria-label={showPin?'Hide PIN':'Show PIN'} aria-pressed={showPin} onClick={()=>setShowPin(v=>!v)}>{showPin?<EyeOff className="h-4 w-4"/>:<Eye className="h-4 w-4"/>}</Button></div></div><Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={()=>{setShowFactor(v=>!v);setFactorCode('');}}>{showFactor?'Hide additional verification':'Use authenticator or recovery code'}</Button>{showFactor&&<div className="space-y-2"><Label htmlFor="pilot-factor-kind">Verification method</Label><select id="pilot-factor-kind" className="w-full rounded-md border bg-background p-2 text-sm" value={factorKind} onChange={e=>{setFactorKind(e.target.value==='recovery'?'recovery':'totp');setFactorCode('');}}><option value="totp">Authenticator code</option><option value="recovery">Recovery code</option></select><Label htmlFor="pilot-factor-code">{factorKind==='totp'?'Six-digit authenticator code':'One-time recovery code'}</Label><Input id="pilot-factor-code" type="password" inputMode={factorKind==='totp'?'numeric':'text'} autoComplete={factorKind==='totp'?'one-time-code':'off'} value={factorCode} onChange={e=>setFactorCode(factorKind==='totp'?e.target.value.replace(/\D/g,'').slice(0,6):e.target.value.replace(/[^A-Za-z0-9_-]/g,'').slice(0,22))} required/></div>}<Button className="w-full" type="submit" disabled={busy||!/^\d{9,10}$/.test(phone)||pin.length!==6||showFactor&&factorCode.length!==(factorKind==='totp'?6:22)}>{busy?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<LockKeyhole className="mr-2 h-4 w-4"/>}Sign in</Button><p className="text-xs text-muted-foreground">Need help signing in? Contact your institution administrator. Self-service PIN recovery is currently unavailable.</p></form></CardContent></Card>
      {message&&<p role="alert" className="mx-auto max-w-xl rounded-lg border bg-background p-3 text-sm">{message}</p>}
    </div>
  </main>;
}
