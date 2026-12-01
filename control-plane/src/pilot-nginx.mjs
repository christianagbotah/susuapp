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
