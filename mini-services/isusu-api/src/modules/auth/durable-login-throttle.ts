import {randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {LOGIN_CAPACITY,nextLoginBucket,loginBucketKey} from './durable-login-policy';
/** Shared per-identity attempt budget. A database conflict never grants an attempt. */
export async function reserveLogin(phone:string,secret:string){
 const key=loginBucketKey(phone,secret),reservation=randomUUID();
 try{return await prisma.$transaction(async tx=>{
  const now=new Date(),previous=await tx.loginAttemptBucket.findUnique({where:{key}});
  const next=nextLoginBucket(previous,now,reservation);if(!next)return null;
  if(previous){const result=await tx.loginAttemptBucket.updateMany({where:{key,reservation:previous.reservation},data:next});if(result.count!==1)return null;}
  else{
   // Only expired security counters are disposable; no account/session or audit record is removed.
   await tx.loginAttemptBucket.deleteMany({where:{expiresAt:{lte:now}}});
   if(await tx.loginAttemptBucket.count()>=LOGIN_CAPACITY)return null;
   await tx.loginAttemptBucket.create({data:{key,...next}});
  }
  return {key,reservation};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:5000});}
 catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))return null;throw e;}
}
export async function clearSuccessfulLogin(token:{key:string;reservation:string}){
 // A concurrent later attempt must not be erased by an earlier successful verification.
 await prisma.loginAttemptBucket.deleteMany({where:token});
}
