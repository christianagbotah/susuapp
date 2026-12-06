'use client';
import {useEffect,useRef,useState} from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
type Session={id:string;createdAt:string;expiresAt:string;current:boolean};
type Report={sessions:Session[];asOf:string};
function valid(r:Report){const now=Date.parse(r.asOf);return Number.isFinite(now)&&Array.isArray(r.sessions)&&r.sessions.length<=200&&r.sessions.filter(s=>s.current===true).length===1&&new Set(r.sessions.map(s=>s.id)).size===r.sessions.length&&r.sessions.every(s=>typeof s.id==='string'&&!!s.id&&typeof s.current==='boolean'&&Number.isFinite(Date.parse(s.createdAt))&&Date.parse(s.createdAt)<=now&&Date.parse(s.expiresAt)>now);}
export function AccountSessions(){
 const [data,setData]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false),tokenRef=useRef<string|null>(null),seq=useRef(0);
 useEffect(()=>{const clear=()=>{if(tokenRef.current!==getApiToken()){++seq.current;tokenRef.current=null;setData(null);setNotice('');setBusy(false);}};window.addEventListener('storage',clear);return()=>{++seq.current;window.removeEventListener('storage',clear);};},[]);
 async function perform(action?:{id:string}|{all:true}){
  if(lock.current)return;const token=getApiToken();if(!token||action&&token!==tokenRef.current){setData(null);setError('Account session changed. Reload active sessions.');return;}
  lock.current=true;const request=++seq.current;setBusy(true);setError('');setNotice('');setData(null);
  try{
   let count=0;
   if(action&&'id' in action){const r=await apiFetch<{id:string;revoked:boolean}>('/api/v1/auth/sessions/'+encodeURIComponent(action.id)+'/revoke',{method:'POST',headers:{Authorization:'Bearer '+token}});if(r.id!==action.id||r.revoked!==true||getApiToken()!==token)throw Error();}
   else if(action){const r=await apiFetch<{revoked:boolean;revokedCount:number;currentPreserved:boolean}>('/api/v1/auth/sessions/revoke-others',{method:'POST',headers:{Authorization:'Bearer '+token}});if(r.revoked!==true||r.currentPreserved!==true||!Number.isSafeInteger(r.revokedCount)||r.revokedCount<0||r.revokedCount>199||getApiToken()!==token)throw Error();count=r.revokedCount;}
   const r=await apiFetch<Report>('/api/v1/auth/sessions',{headers:{Authorization:'Bearer '+token}});
   if(request!==seq.current||getApiToken()!==token)return;if(!valid(r)||action&&'id' in action&&r.sessions.some(s=>s.id===action.id))throw Error();
   tokenRef.current=token;setData(r);
   if(action&&'id' in action)setNotice('Session revocation confirmed by the server.');
   else if(action)setNotice(count+' other session(s) revoked. Current session preserved.'+(r.sessions.some(s=>!s.current)?' Other sessions are still present; review the refreshed list.':''));
  }catch{if(request===seq.current)setError('Active session evidence unavailable or revocation not confirmed. Reload before retrying.');}
  finally{lock.current=false;if(request===seq.current)setBusy(false);}
 }
 const visible=data&&tokenRef.current===getApiToken()?data:null;
 return <Card><CardHeader><CardTitle>Active account sessions</CardTitle><CardDescription>Review sessions recorded by the authentication server. Device type, location and last activity are not currently verified.</CardDescription></CardHeader><CardContent className="space-y-3">
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>void perform()}>{busy?'Checking…':'Load active sessions'}</Button>{visible?.sessions.some(s=>!s.current)&&<Button variant="outline" disabled={busy} onClick={()=>{if(window.confirm('Sign out every other active session? This session will stay signed in.'))void perform({all:true});}}>Sign out other sessions</Button>}</div>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
 {visible&&<><p className="text-xs text-muted-foreground">Server snapshot: {new Date(visible.asOf).toLocaleString()}</p>{visible.sessions.map(s=><div key={s.id} className="border rounded p-3 space-y-2 text-sm break-words"><p className="font-medium">{s.current?'Current session':'Other session'} · {s.id.slice(-8)}</p><p>Signed in: {new Date(s.createdAt).toLocaleString()}</p><p>Expires: {new Date(s.expiresAt).toLocaleString()}</p>{!s.current&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>{if(window.confirm('Sign out this other session?'))void perform({id:s.id});}}>Revoke session</Button>}</div>)}</>}
 </CardContent></Card>;
}
