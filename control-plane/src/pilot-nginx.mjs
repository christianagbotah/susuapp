// Exact-route extension for the commercial preview. Only the isolated receiver can store untrusted callback evidence.
const guard='    if ($request_method !~ ^(GET|HEAD)$) { return 405; }';
const api='    location ^~ /api/ { return 503; }';
const callbackPrefix='/api/subscription/';
function once(s,a,b){if(s.split(a).length!==2)throw Error('Commercial configuration differs from reviewed boundary');return s.replace(a,b);}
export function pilotNginx(source){
 if(!source.includes('server_name isusupro.lightworldtech.com;')||source.includes('isusupro_pilot_method_allowed')||source.includes('location = /api/subscription/'))throw Error('Unexpected commercial configuration');
 const withGuard=once(source,guard,'    if ($isusupro_pilot_method_allowed = 0) { return 405; }');
 const routes=[
 '    location = '+callbackPrefix+'callback {',
 '        if ($request_method != POST) { return 405; }',
 '        client_max_body_size 16k;',
 '        access_log off;',
 '        proxy_pass http://127.0.0.1:4178;',
 '        proxy_connect_timeout 3s;',
 '        proxy_read_timeout 10s;',
 '        proxy_send_timeout 10s;',
 '    }',
 api].join('\n');
 const config=once(withGuard,api,routes);
 return ['# Owner pilot: exact POST callback only, no public billing operations.','map "$request_method:$uri" $isusupro_pilot_method_allowed {','    default 0;','    ~^(GET|HEAD): 1;','    "POST:/api/subscription/callback" 1;','}',config].join('\n');
}

// Extend the exact existing direct route without removing its callback or relaxing other API guards.
export function onlinePilotNginx(source){
 if(!source.includes('map "$request_method:$uri" $isusupro_pilot_method_allowed {')||!source.includes('location = /api/subscription/callback {')||source.includes('/api/subscription/online/'))throw Error('Unexpected existing pilot configuration');
 const map='    "POST:/api/subscription/callback" 1;';
 const routes=[
 '    location = /api/subscription/online/callback {',
 '        if ($request_method != POST) { return 405; }',
 '        client_max_body_size 16k;',
 '        access_log off;',
 '        proxy_pass http://127.0.0.1:4178;',
 '        proxy_connect_timeout 3s;',
 '        proxy_read_timeout 10s;',
 '        proxy_send_timeout 10s;',
 '    }',
 '    location = /api/subscription/online/return {',
 '        default_type text/html;',
 '        return 200 \'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Payment verification pending | iSusuPro</title><h1>Payment verification pending</h1><p>Return to your iSusuPro test session. This page is not proof of payment.</p><a href="/">Back to iSusuPro</a></html>\';',
 '    }',
 '    location = /api/subscription/online/cancel {',
 '        default_type text/html;',
 '        return 200 \'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Checkout cancelled | iSusuPro</title><h1>Checkout cancelled</h1><p>No new charge will be requested automatically.</p><a href="/">Back to iSusuPro</a></html>\';',
 '    }',api].join('\n');
 return once(once(source,map,map+'\n    "POST:/api/subscription/online/callback" 1;'),api,routes);
}
