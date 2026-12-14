'use client';
import {useEffect,useState,useRef} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {UserPlus} from 'lucide-react';

const roleOptions=['customer','agent','treasurer','loan_officer','branch_manager','accountant','teller','field_supervisor','compliance_officer'];
type Fields={name:string;email:string;phone:string;role:string;pin:string;confirm:string;adminPin:string};
const initial=(role:string):Fields=>({name:'',email:'',phone:'',role,pin:'',confirm:'',adminPin:''});
export function PilotEnrollment({load,mutate,role,onEnrolled}:{load:(path:string)=>Promise<unknown>;mutate:(path:string,body:Record<string,string>)=>Promise<unknown>;role?:string;onEnrolled:()=>void}){
 const defaultRole=role==='agent'?'agent':'customer';
 const [enabled,setEnabled]=useState(false),[open,setOpen]=useState(false),[fields,setFields]=useState<Fields>(()=>initial(defaultRole)),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[result,setResult]=useState('');
 const live=useRef(false),inFlight=useRef(false),loader=useRef(load);loader.current=load;
 useEffect(()=>{let current=true;live.current=true;loader.current('/users/pilot-enrollment').then(v=>{const r=v as Record<string,unknown>|null;if(current)setEnabled(r?.enabled===true&&r.scope==='internal_pilot_only'&&r.financialActivation==='disabled');}).catch(()=>{if(current)setEnabled(false);});return()=>{current=false;live.current=false;};},[]);
 const valid=fields.name.trim()===fields.name&&fields.name.length>=2&&fields.name.length<=100&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)&&/^0[2-5]\d{8}$/.test(fields.phone)&&roleOptions.includes(fields.role)&&/^\d{6}$/.test(fields.pin)&&fields.pin===fields.confirm&&/^\d{6}$/.test(fields.adminPin)&&fields.adminPin!==fields.pin;
 function field(k:keyof Fields,v:string){setFields(f=>({...f,[k]:v}));}
 function toggle(next:boolean){if(inFlight.current)return;setOpen(next);setFields(initial(defaultRole));setMessage('');if(next)setResult('');}
 async function submit(e:React.FormEvent){
  e.preventDefault();if(!valid||inFlight.current)return;
  inFlight.current=true;setBusy(true);setMessage('');
  const body={name:fields.name,email:fields.email,phone:fields.phone,role:fields.role,pin:fields.pin,adminPin:fields.adminPin};
  setFields(f=>({...f,pin:'',confirm:'',adminPin:''}));
  try{
   const value=await mutate('/users/pilot-enrollment',body) as {state?:unknown;financialActivation?:unknown;account?:{id?:unknown;name?:unknown;role?:unknown;kycLevel?:unknown}};
   if(value?.state!=='enrolled'||value.financialActivation!=='disabled'||typeof value.account?.id!=='string'||!value.account.id||value.account.name!==body.name||value.account.role!==body.role||value.account.kycLevel!=='none')throw Error('Unverified enrollment');
   if(live.current){setOpen(false);setFields(initial(defaultRole));setResult('Account enrolled. KYC and financial access remain unapproved.');onEnrolled();}
  }catch{if(live.current)setMessage('Enrollment was not confirmed. Close this form and refresh the directory before retrying.');}
  finally{inFlight.current=false;if(live.current)setBusy(false);}
 }
 if(!enabled)return null;
 return <div className="space-y-2"><Button onClick={()=>toggle(true)}><UserPlus className="mr-2 size-4"/>Enroll account</Button>{result&&<p role="status" className="text-sm">{result}</p>}
 <Dialog open={open} onOpenChange={toggle}><DialogContent><DialogHeader><DialogTitle>Enroll institutional pilot account</DialogTitle><DialogDescription>Verify identity and approved role in person. The recipient and administrator enter their own private PINs. This creates an identity only; no wallet funds or commercial access.</DialogDescription></DialogHeader>
 <form onSubmit={submit} noValidate className="space-y-3">
  <label className="block space-y-1 text-sm">Full name<Input value={fields.name} maxLength={100} onChange={e=>field('name',e.target.value)} disabled={busy}/></label>
  <label className="block space-y-1 text-sm">Email<Input type="email" value={fields.email} maxLength={254} onChange={e=>field('email',e.target.value)} disabled={busy}/></label>
  <label className="block space-y-1 text-sm">Ghana mobile number<Input type="tel" inputMode="numeric" value={fields.phone} onChange={e=>field('phone',e.target.value.replace(/\D/g,'').slice(0,10))} disabled={busy}/></label>
  <label className="block space-y-1 text-sm">Approved role<select className="h-10 w-full rounded-md border bg-background px-3" value={fields.role} onChange={e=>field('role',e.target.value)} disabled={busy||!!role}>{roleOptions.map(r=><option key={r} value={r}>{r.replaceAll('_',' ')}</option>)}</select></label>
  {([['pin','Recipient PIN'],['confirm','Confirm recipient PIN'],['adminPin','Administrator PIN']] as const).map(([key,label])=><label key={key} className="block space-y-1 text-sm">{label}<Input type="password" inputMode="numeric" autoComplete="off" value={fields[key]} onChange={e=>field(key,e.target.value.replace(/\D/g,'').slice(0,6))} disabled={busy}/></label>)}
  {message&&<p role="alert" className="text-sm text-destructive">{message}</p>}
  <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={()=>toggle(false)} disabled={busy}>Cancel</Button><Button type="submit" disabled={!valid||busy}>{busy?'Enrolling…':'Confirm enrollment'}</Button></div>
 </form></DialogContent></Dialog></div>;
}
