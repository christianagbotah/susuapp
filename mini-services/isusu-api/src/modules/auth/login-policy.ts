/** Canonical Ghana local mobile format; reject malformed inputs, not just strip them. */
export function normalizeGhanaPhone(input:string):string|null {
  const value=input.trim().replace(/\s/g,'');
  if(/^0\d{9}$/.test(value))return value;
  if(/^\+?233[1-9]\d{8}$/.test(value))return '0'+value.replace(/^\+?233/,'');
  if(/^[1-9]\d{8}$/.test(value))return '0'+value;
  return null;
}
/** Bounded single-process throttle. Production scale-out needs shared durable rate limiting. */
export class LoginThrottle {
  private attempts=new Map<string,{count:number;until:number}>();
  constructor(private readonly limit=5,private readonly windowMs=15*60*1000,private readonly capacity=10000){}
  reserve(key:string,now=Date.now()):boolean {
    let entry=this.attempts.get(key);
    if(entry&&entry.until<=now){this.attempts.delete(key);entry=undefined;}
    if(!entry){
      if(this.attempts.size>=this.capacity){for(const [k,v] of this.attempts)if(v.until<=now)this.attempts.delete(k);}
      if(this.attempts.size>=this.capacity)return false;
      entry={count:0,until:now+this.windowMs};this.attempts.set(key,entry);
    }
    if(entry.count>=this.limit)return false;
    entry.count++;return true;
  }
  clear(key:string){this.attempts.delete(key);}
}
