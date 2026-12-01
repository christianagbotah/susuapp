// Exact-route extension for the commercial preview. No callback payload is trusted or stored.
const guard='    if ($request_method !~ ^(GET|HEAD)$) { return 405; }';
const api='    location ^~ /api/ { return 503; }';
const callbackPrefix='/api/subscription/';
const page=(title,body)=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | iSusuPro</title></head><body><main><h1>${title}</h1><p>${body}</p><p>No subscription or institution workspace has been activated. The operator must verify the transaction independently.</p><p><a href="/">Return to iSusuPro</a></p></main></body></html>`;
function once(s,a,b){if(s.split(a).length!==2)throw Error('Commercial configuration differs from reviewed boundary');return s.replace(a,b);}
export function pilotNginx(source){
 if(!source.includes('server_name isusupro.lightworldtech.com;')||source.includes('isusupro_pilot_method_allowed')||source.includes('location = /api/subscription/'))throw Error('Unexpected commercial configuration');
 const withGuard=once(source,guard,'    if ($isusupro_pilot_method_allowed = 0) { return 405; }');
 const routes=[
 '    location = '+callbackPrefix+'callback {',
 '        if ($request_method != POST) { return 405; }',
 '        client_max_body_size 16k;',
 '        access_log off;',
 '        return 204;', // Transport acknowledgement only. No payment authority.
 '    }',
 ...['return','cancel'].map(kind=>[
 '    location = '+callbackPrefix+kind+' {',
 '        access_log off;',
 '        default_type text/html;',
 "        return 200 '"+(kind==='return'?page('Payment verification pending','Your owner test checkout has returned. The payment is not confirmed by this page.'):page('Checkout cancelled or interrupted','No new payment will be requested automatically.'))+"';",
 '    }'].join('\n')),
 api].join('\n');
 const config=once(withGuard,api,routes);
 return ['# Owner pilot: exact POST callback only, no public billing operations.','map "$request_method:$uri" $isusupro_pilot_method_allowed {','    default 0;','    ~^(GET|HEAD): 1;','    "POST:/api/subscription/callback" 1;','}',config].join('\n');
}
