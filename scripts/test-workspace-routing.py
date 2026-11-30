#!/usr/bin/env python3
"""Disposable local TLS routing rehearsal; never loads or reloads production nginx."""
import http.server
import json
import os
import pathlib
import socket
import ssl
import subprocess
import tempfile
import threading
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
HOSTS = ['route-one-isusu.lightworldtech.com', 'route-two-isusu.lightworldtech.com']

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=json.dumps({'workspace':self.server.workspace,'host':self.headers.get('Host'),'forwardedHost':self.headers.get('X-Forwarded-Host'),'forwarded':self.headers.get('Forwarded')}).encode()
        self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    do_POST=do_GET
    def log_message(self,*args): pass

def allocate_server(start):
    for port in range(start,30000):
        try: return http.server.ThreadingHTTPServer(('127.0.0.1',port),Handler)
        except OSError: continue
    raise RuntimeError('No disposable loopback fixture port available')

def main():
    nginx=os.environ.get('ISUSU_TEST_NGINX','nginx')
    servers=[];process=None
    with tempfile.TemporaryDirectory(prefix='isusu-route-fixture-') as directory:
        p=pathlib.Path(directory)
        try:
            for i in range(2):
                server=allocate_server(25000);server.workspace=f'fixture-{i+1}';servers.append(server);threading.Thread(target=server.serve_forever,daemon=True).start()
            with socket.socket() as reservation:
                reservation.bind(('127.0.0.1',0));tls_port=reservation.getsockname()[1]
            subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+HOSTS[0],'-addext','subjectAltName=DNS:'+HOSTS[0]+',DNS:'+HOSTS[1],'-keyout',str(p/'key.pem'),'-out',str(p/'cert.pem')],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            rows=[{'workspaceId':f'00000000-0000-4000-8000-00000000000{i+1}','slug':f'route-{name}','hosting':'managed','releaseSha':'a'*40,'webPort':servers[i].server_port,'apiPort':29998-i} for i,name in enumerate(['one','two'])]
            js="""import {renderWorkspacePreview} from './control-plane/src/nginx-workspace.mjs';const rows=JSON.parse(process.argv[1]);for(const row of rows)process.stdout.write(renderWorkspacePreview(row,'127.0.0.1'));"""
            conf=subprocess.check_output(['node','--input-type=module','-e',js,json.dumps(rows)],cwd=ROOT,text=True)
            conf=conf.replace('listen 127.0.0.1:443 ssl;',f'listen 127.0.0.1:{tls_port} ssl;')
            for name in ['one','two']:
                base=f'/etc/isusupro-instances/route_{name}/tls/'
                conf=conf.replace(base+'fullchain.pem',str(p/'cert.pem')).replace(base+'privkey.pem',str(p/'key.pem'))
            # Dedicated fixture listener only; unknown hosts must not fall through to another workspace.
            default=f'server {{ listen 127.0.0.1:{tls_port} ssl default_server; server_name _; ssl_certificate {p}/cert.pem; ssl_certificate_key {p}/key.pem; return 421; }}'
            (p/'nginx.conf').write_text(f'worker_processes 1; pid {p}/nginx.pid; error_log {p}/error.log; events {{worker_connections 32;}} http {{access_log off; client_body_temp_path {p}/body; proxy_temp_path {p}/proxy; {default}\n{conf}}}')
            subprocess.run([nginx,'-t','-p',directory+'/', '-c',str(p/'nginx.conf')],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            process=subprocess.Popen([nginx,'-p',directory+'/', '-c',str(p/'nginx.conf'),'-g','daemon off;'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            def call(sni,host,path='/',method='GET',forged=False):
                args=['curl','--silent','--show-error','--max-time','5','--noproxy','*','--cacert',str(p/'cert.pem'),'--resolve',f'{sni}:{tls_port}:127.0.0.1','-H','Host: '+host,'-X',method,'-w','\n%{http_code}',f'https://{sni}:{tls_port}{path}']
                if forged: args[1:1]=['-H','X-Forwarded-Host: '+HOSTS[1],'-H','Forwarded: host='+HOSTS[1]]
                result=subprocess.check_output(args,text=True);body,status=result.rsplit('\n',1);return int(status),body
            for _ in range(40):
                if process.poll() is not None: raise RuntimeError('Fixture nginx exited')
                try:
                    with socket.create_connection(('127.0.0.1',tls_port),timeout=.2): break
                except OSError: time.sleep(.1)
            for i,host in enumerate(HOSTS):
                status,body=call(host,host,forged=True);assert status==200;data=json.loads(body);assert data=={'workspace':f'fixture-{i+1}','host':host,'forwardedHost':host,'forwarded':None}
                assert call(host,host,'/api/nest/loans/repay','POST')[0]==405
                assert call(host,host,'/api/payments/config')[0]==503
            assert call(HOSTS[0],HOSTS[1])[0]==421
            assert call(HOSTS[1],HOSTS[0])[0]==421
            assert call(HOSTS[0],'unknown-isusu.lightworldtech.com')[0]==421
            assert call(HOSTS[0],HOSTS[0]+':443')[0]==421
            print('Two isolated HTTPS workspace routes verified: exact host/SNI, forwarded headers, mutation and payment gates, unknown host denial.')
        finally:
            if process is not None:
                process.terminate()
                try: process.wait(timeout=5)
                except subprocess.TimeoutExpired: process.kill();process.wait()
            for server in servers: server.shutdown();server.server_close()

if __name__=='__main__':main()
