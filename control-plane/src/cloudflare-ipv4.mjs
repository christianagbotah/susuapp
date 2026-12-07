import https from 'node:https';

/** Restrict only Cloudflare API traffic to the token's authorized IPv4 egress. */
export function cloudflareIpv4Transport(url, options={}, request=https.request){
 if(!(url instanceof URL)||url.origin!=='https://api.cloudflare.com'||url.username||url.password||url.hash||!url.pathname.startsWith('/client/v4/')||!['GET','POST'].includes(options.method)||options.redirect!=='error')return Promise.reject(new Error('Invalid Cloudflare transport request'));
 return new Promise((resolve,reject)=>{
  const fail=()=>reject(new Error('Cloudflare IPv4 transport unavailable'));
  const signal=options.signal??AbortSignal.timeout(10000);
  const req=request(url,{method:options.method,headers:options.headers,family:4,signal,agent:false,rejectUnauthorized:true},res=>{
   const status=res.statusCode??0;
   if(status>=300&&status<400){res.destroy();fail();return;}
   const chunks=[];let length=0;
   res.on('data',chunk=>{length+=chunk.length;if(length>2*1024*1024){res.destroy();req.destroy();fail();return;}chunks.push(chunk);});
   res.on('error',fail);res.on('aborted',fail);
   res.on('end',()=>resolve({ok:status>=200&&status<300,status,json:async()=>JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
  });
  req.on('error',fail);
  req.end(options.body);
 });
}
