'use client';
import { useEffect,useState,useRef } from 'react';
import { useTheme } from 'next-themes';
import { Building2,LayoutDashboard,Users,UsersRound,Landmark,Wallet,Briefcase,Receipt,Calculator,ShieldCheck,Settings,BookOpen,BarChart3,LogOut,Menu,PanelLeftClose,PanelLeftOpen,RefreshCw,Eye,Moon,Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card,CardContent,CardHeader,CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { RowActions,RowAction } from '@/components/ui/row-actions';
import type { ReactNode } from 'react';
import {PilotEnrollment} from './pilot-enrollment';
import {MfaSettings} from './mfa-settings';

type Profile={id:string;name:string;role:string;branch?:string};
type RecordRow=Record<string,unknown>;
type Column={key:string;label:string;money?:'cedis'|'pesewas'};
type PageSpec={id:string;label:string;icon:typeof Users;roles:string[];path?:string;shape?:string;filter?:string;columns?:Column[];note?:string};
const admin=['admin'], finance=['admin','accountant'], review=['admin','accountant','compliance_officer'];
const c=(key:string,label:string,money?:Column['money']):Column=>({key,label,money});
const directory=[c('name','Name'),c('role','Role'),c('branch','Branch'),c('kycLevel','Recorded KYC'),c('memberSince','Member since')];
const loans=[c('applicantName','Applicant'),c('type','Product'),c('amount','Principal','cedis'),c('status','Status'),c('branch','Branch')];
const groups=[c('name','Group'),c('contributionFrequency','Frequency'),c('contributionAmount','Contribution','cedis'),c('memberCount','Recorded members'),c('status','Status')];
const pages:PageSpec[]=[
 {id:'dashboard',label:'Dashboard',icon:LayoutDashboard,roles:['*']},
 {id:'customers',label:'Customers',icon:Users,roles:admin,path:'/users/directory?limit=200&role=customer',shape:'directory',filter:'customer',columns:directory,note:'Recent bounded account directory; customer registration requires an approved enrollment workflow.'},
 {id:'users',label:'Users',icon:UsersRound,roles:admin,path:'/users/directory?limit=200',shape:'directory',columns:directory},
 {id:'loans',label:'Loans',icon:Landmark,roles:[...review,'customer'],path:'/loans',columns:loans,note:'Recorded applications and loans. Approval, disbursement and repayment remain separately controlled.'},
 {id:'pipeline',label:'Loan pipeline',icon:Landmark,roles:['loan_officer','branch_manager'],path:'/loans/pipeline',columns:[c('applicantName','Applicant'),c('productName','Product'),c('status','Status'),c('branch','Branch')]},
 {id:'agents',label:'Agents',icon:Briefcase,roles:admin,path:'/users/directory?limit=200&role=agent',shape:'directory',filter:'agent',columns:directory},
 {id:'susu',label:'Susu',icon:UsersRound,roles:admin,path:'/susu/admin-directory',shape:'groups',columns:groups},
 {id:'my-susu',label:'Susu',icon:UsersRound,roles:['customer','treasurer'],path:'/susu/groups',columns:groups,note:'Only your active memberships are included.'},
 {id:'payroll',label:'Payroll',icon:Wallet,roles:finance,path:'/payroll/runs',columns:[c('period','Period'),c('revision','Revision'),c('status','Status')],note:'Recorded draft runs; no salary payment authority.'},
 {id:'ssnit',label:'SSNIT',icon:Receipt,roles:finance,path:'/payroll/tier3',shape:'staff',columns:[c('staffCode','Staff code'),c('name','Name')],note:'Recorded payroll roster only; statutory remittance and pension eligibility are not certified.'},
 {id:'tax',label:'Tax & GRA',icon:Calculator,roles:finance,note:'Tax filing and payment integration require operational acceptance. No filing status is fabricated.'},
 {id:'accounting',label:'Accounting',icon:BookOpen,roles:review,path:'/journal?limit=200',columns:[c('entryNo','Reference'),c('date','Date'),c('source','Source'),c('memo','Narration')],note:'Recent recorded journal entries; not an approved financial statement.'},
 {id:'reports',label:'Reports',icon:BarChart3,roles:review,path:'/accounting/periods',shape:'records',columns:[c('period','Period'),c('revision','Revision'),c('status','Status')],note:'Recorded period reviews, not certified statements.'},
 {id:'kyc',label:'KYC Verification',icon:ShieldCheck,roles:admin,path:'/users/directory?limit=200&role=customer',shape:'directory',filter:'customer',columns:directory,note:'Recorded KYC labels only, not a new verification decision.'},
 {id:'compliance',label:'Compliance',icon:ShieldCheck,roles:['admin','compliance_officer'],path:'/audit?limit=100',columns:[c('action','Action'),c('entityType','Record type'),c('createdAt','Date')],note:'Recent recorded audit events, not complete audit coverage.'},
 {id:'transactions',label:'Transactions',icon:Wallet,roles:['customer'],path:'/transactions/recorded-history',shape:'history',columns:[c('reference','Reference'),c('date','Date'),c('type','Type'),c('amountP','Amount','pesewas'),c('status','Status')]},
 {id:'settings',label:'Settings',icon:Settings,roles:['*']},
];
function rowsOf(value:unknown, spec:PageSpec):{rows:RecordRow[];bounded:boolean}{
 const v=value as RecordRow|null;let list:unknown=value,bounded=false;
 if(spec.shape==='directory'||spec.shape==='groups'||spec.shape==='history'){
   const scope=spec.shape==='directory'?'recorded_account_directory_only':spec.shape==='groups'?'recorded_institution_group_directory_only':'recent_recorded_transactions_only';
   if(!v||v.scope!==scope||typeof v.hasMore!=='boolean')throw Error('Invalid directory');list=v.rows;bounded=v.hasMore;
 }else if(spec.shape==='staff'){if(!v||v.status!=='recorded_unverified')throw Error('Invalid roster');list=v.staff;}
 else if(spec.shape==='records'){if(!v||v.authorization!=='not_authorized')throw Error('Invalid review records');list=v.records;}
 if(!Array.isArray(list)||list.length>1000||list.some(x=>!x||typeof x!=='object'||Array.isArray(x)||typeof x.id!=='string'||!x.id))throw Error('Invalid record list');
 // Keep only explicitly displayed fields, never render arbitrary API payloads.
 if(spec.filter&&(v?.role!==spec.filter||list.some((x:RecordRow)=>x.role!==spec.filter)))throw Error('Invalid role-scoped directory');
 const selected=list;
 const rows=selected.map((x:RecordRow)=>Object.fromEntries([['id',x.id],...(spec.columns??[]).map(col=>{const v=x[col.key];return [col.key,typeof v==='string'||typeof v==='number'&&Number.isFinite(v)?v:null];})]));
 return {rows,bounded};
}
function display(row:RecordRow,col:Column){
 const v=row[col.key];if(v===null||v===undefined||v==='')return '—';
 if(col.money){if(typeof v!=='number'||!Number.isFinite(v))return 'Unavailable';return new Intl.NumberFormat('en-GH',{style:'currency',currency:'GHS'}).format(col.money==='pesewas'?v/100:v);}
 return String(v).replaceAll('_',' ');
}
type Mutation=(path:string,body:Record<string,string>)=>Promise<unknown>;
function Records({spec,load,mutate}:{spec:PageSpec;load:(path:string)=>Promise<unknown>;mutate?:Mutation}){
 const [result,setResult]=useState<ReturnType<typeof rowsOf>|null>(null),[state,setState]=useState<'loading'|'ready'|'error'>('loading'),[search,setSearch]=useState(''),[detail,setDetail]=useState<RecordRow|null>(null),[revision,setRevision]=useState(0);
 const loader=useRef(load);loader.current=load;
 useEffect(()=>{let valid=true;setResult(null);setState('loading');setDetail(null);if(spec.path)loader.current(spec.path).then(v=>{if(valid){setResult(rowsOf(v,spec));setState('ready');}}).catch(()=>{if(valid)setState('error');});return()=>{valid=false;};},[spec,revision]);
 if(!spec.path)return <Card><CardHeader><CardTitle>Operational setup required</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">{spec.note}</CardContent></Card>;
 const filtered=result?.rows.filter(row=>(spec.columns??[]).some(col=>display(row,col).toLowerCase().includes(search.trim().toLowerCase())))??[];
 return <Card><CardHeader className="gap-3"><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>{spec.label} records</CardTitle><Button variant="outline" onClick={()=>setRevision(v=>v+1)} disabled={state==='loading'}><RefreshCw className="mr-2 size-4"/>Refresh</Button></div>{spec.note&&<p className="text-sm text-muted-foreground">{spec.note}</p>}{mutate&&['users','customers','agents'].includes(spec.id)&&<PilotEnrollment load={load} mutate={mutate} role={spec.filter} onEnrolled={()=>setRevision(v=>v+1)}/>}<Input aria-label={'Search '+spec.label} placeholder="Search records…" value={search} onChange={e=>setSearch(e.target.value)} className="max-w-sm"/></CardHeader><CardContent>
 {state==='loading'?<p role="status">Loading records…</p>:state==='error'?<p role="alert">Records unavailable. Refresh to retry; no balance or record count is assumed.</p>:<>
 <p className="mb-3 text-sm text-muted-foreground">{result?.bounded?'Partial directory · ':''}{filtered.length} displayed record{filtered.length===1?'':'s'}</p>
 {filtered.length===0?<div className="rounded-xl border border-dashed p-8 text-center"><spec.icon className="mx-auto mb-3 size-8 text-muted-foreground"/><p className="font-medium">{search?'No matching records':'No records to display'}</p><p className="mt-1 text-sm text-muted-foreground">{result?.bounded?'Additional records may exist outside the loaded directory.':'No records returned for this view.'}</p></div>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/50"><tr>{spec.columns?.map(col=><th key={col.key} className="px-3 py-3 text-left font-medium whitespace-nowrap">{col.label}</th>)}<th className="w-px px-2 text-right">Action</th></tr></thead><tbody>{filtered.map(row=><tr key={String(row.id)} className="border-b">{spec.columns?.map(col=><td key={col.key} className="px-3 py-3">{display(row,col)}</td>)}<td className="w-px px-2 text-right"><RowActions><RowAction onSelect={()=>setDetail(row)}><Eye/>View details</RowAction></RowActions></td></tr>)}</tbody></table></div>}</>}
 <Dialog open={detail!==null} onOpenChange={open=>{if(!open)setDetail(null);}}><DialogContent><DialogHeader><DialogTitle>Record details</DialogTitle><DialogDescription>Recorded fields only</DialogDescription></DialogHeader>{detail&&<dl className="space-y-3">{spec.columns?.map(col=><div key={col.key}><dt className="text-sm text-muted-foreground">{col.label}</dt><dd className="break-words font-medium">{display(detail,col)}</dd></div>)}</dl>}</DialogContent></Dialog>
 </CardContent></Card>;
}
export function InstitutionPortal({profile,busy,onSignOut,load,mutate,onMfaActivated,children}:{profile:Profile;busy:boolean;onSignOut:()=>void;load:(path:string)=>Promise<unknown>;mutate?:Mutation;onMfaActivated?:(codes:string[])=>void;children:ReactNode}){
 const [active,setActive]=useState('dashboard'),[collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false);
 const scroll=useRef<HTMLElement>(null);const {resolvedTheme,setTheme}=useTheme();
 const allowed=pages.filter(p=>p.roles.includes('*')||p.roles.includes(profile.role));const current=allowed.find(p=>p.id===active)??allowed[0];
 function navigate(id:string){setActive(id);setMobile(false);scroll.current?.scrollTo({top:0});}
 const nav=<nav aria-label="Institutional navigation" className="flex-1 overflow-y-auto space-y-1 p-3">{allowed.map(p=><button type="button" key={p.id} aria-label={p.label} aria-current={current.id===p.id?'page':undefined} onClick={()=>navigate(p.id)} className={'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm '+(current.id===p.id?'bg-primary/10 text-primary font-semibold':'text-muted-foreground hover:bg-muted hover:text-foreground')}><p.icon className="size-[18px] shrink-0"/><span className={collapsed?'md:sr-only':''}>{p.label}</span></button>)}<a href="/manual" className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted"><BookOpen className="size-[18px] shrink-0"/><span className={collapsed?'md:sr-only':''}>Help &amp; Manual</span></a></nav>;
 return <div className="flex h-dvh min-w-0 bg-muted/30 text-foreground"><aside className={(mobile?'flex fixed inset-y-0 left-0 z-40 w-64 shadow-xl md:static md:shadow-none ':'hidden md:flex ')+(collapsed?'md:w-20 ':'md:w-64 ')+'shrink-0 flex-col border-r bg-background'}><div className="flex h-16 items-center gap-3 border-b px-4"><Building2 className="size-7 shrink-0 text-primary"/><div className={collapsed?'md:sr-only':''}><p className="font-bold">iSusuPro</p><p className="text-xs text-muted-foreground">Institutional workspace</p></div></div>{nav}<div className="border-t p-3"><Button variant="ghost" className="hidden w-full md:flex" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<PanelLeftOpen/>:<><PanelLeftClose/>Collapse</>}</Button><p className={'truncate text-sm font-medium '+(collapsed?'md:sr-only':'')}>{profile.name}</p><p className={'truncate text-xs text-muted-foreground '+(collapsed?'md:sr-only':'')}>{profile.role.replaceAll('_',' ')}</p></div></aside>{mobile&&<button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={()=>setMobile(false)}/>}<div className="flex min-w-0 flex-1 flex-col"><header className="flex shrink-0 min-h-16 flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-2"><div className="flex items-center gap-2 min-w-0"><Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation" onClick={()=>setMobile(v=>!v)}><Menu/></Button><div className="min-w-0"><h1 className="font-semibold">{current.label}</h1><p className="truncate text-xs text-muted-foreground">{profile.branch||'Institutional workspace'}</p></div></div><div className="flex gap-2"><Button variant="ghost" size="icon" aria-label="Toggle theme" onClick={()=>setTheme(resolvedTheme==='dark'?'light':'dark')}>{resolvedTheme==='dark'?<Sun/>:<Moon/>}</Button><Button variant="outline" disabled={busy} onClick={onSignOut}><LogOut className="mr-1 size-4"/>Sign out</Button></div></header>
 <main ref={scroll} className="min-w-0 flex-1 overflow-y-auto px-4 py-5 md:px-6"><div className="mx-auto max-w-screen-2xl space-y-5"><div role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">Financial transactions require separate operational approval. You can view available institutional records.</div>
 {current.id==='dashboard'?children:current.id==='settings'?<><Card><CardHeader><CardTitle>Account settings</CardTitle></CardHeader><CardContent className="space-y-2 text-sm"><p>Name: {profile.name}</p><p>Role: {profile.role.replaceAll('_',' ')}</p><p>Branch: {profile.branch||'Not recorded'}</p><p className="text-muted-foreground">Contact your institution administrator for access or enrollment changes.</p></CardContent></Card>{mutate&&onMfaActivated&&<MfaSettings load={load} mutate={mutate} onActivated={onMfaActivated}/>}</>:<Records key={current.id} spec={current} load={load} mutate={profile.role==='admin'?mutate:undefined}/>}</div></main></div></div>;
}
