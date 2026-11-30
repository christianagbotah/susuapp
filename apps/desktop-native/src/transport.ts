import {invoke} from '@tauri-apps/api/core';
import {origin} from '../../mobile-native/src/api';
/** The Rust command independently restricts all routes, methods and origin. */
export const desktopFetch:typeof fetch=async(input,init)=>{
 if(typeof input!=='string'||!input.startsWith(origin+'/api/nest/'))throw new Error('Unsupported request');
 if(init?.signal?.aborted)throw new Error('Request cancelled');
 const path=input.slice((origin+'/api/nest').length),headers=new Headers(init?.headers),auth=headers.get('Authorization');
 const method=init?.method??'GET';
 const body=typeof init?.body==='string'?JSON.parse(init.body):null;
 const result=await invoke<{status:number;body:string}>('customer_api',{path,method,token:auth?.startsWith('Bearer ')?auth.slice(7):null,body});
 if(init?.signal?.aborted)throw new Error('Request cancelled');
 return new Response(result.body,{status:result.status,headers:{'Content-Type':'application/json'}});
};
