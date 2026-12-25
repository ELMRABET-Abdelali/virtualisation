#!/usr/bin/env python3
import os, pathlib, sys, json, subprocess, secrets, ssl, socket, time
import urllib.request,urllib.error
os.umask(0o077); root=pathlib.Path('/opt/buildapps'); os.chdir(root); d=root/'secrets'; d.mkdir(exist_ok=True)
hosts=[f'{prefix}.{os.environ["LAB_DOMAIN"]}' for prefix,_,_,_ in json.loads((root/'routes.json').read_text())]
cert=pathlib.Path(sys.argv[1]);key=pathlib.Path(sys.argv[2]);chain=pathlib.Path(sys.argv[3]) if len(sys.argv)>3 else None
def run(*a,**kw):return subprocess.run(a,check=True,**kw)
assert (d/'admin-verified').read_text().splitlines()==['npm','portainer','nextcloud','guacamole','kuma']
assert run('openssl','pkey','-in',str(key),'-pubout',capture_output=True).stdout==run('openssl','x509','-in',str(cert),'-pubkey','-noout',capture_output=True).stdout
for host in hosts:run('openssl','x509','-in',str(cert),'-noout','-checkhost',host)
def api(method,path,body=None,token=None,ctype='application/json'):
    h={'Content-Type':ctype}
    if token:h['Authorization']='Bearer '+token
    req=urllib.request.Request('http://127.0.0.1:8181/api'+path,data=body if isinstance(body,bytes) else json.dumps(body).encode() if body is not None else None,headers=h,method=method)
    try:
        with urllib.request.urlopen(req,timeout=30) as r:return json.loads(r.read())
    except urllib.error.HTTPError as e:raise RuntimeError(f'NPM {method} {path}: HTTP {e.code}') from None
pw=(d/'npm-admin-password').read_text().strip()
token=api('POST','/tokens',{'identity':'admin@example.com','secret':pw})['token']
existing=api('GET','/nginx/proxy-hosts',token=token)
name='BuildApps lab HTTPS'
cs=[v for v in api('GET','/nginx/certificates',token=token) if v.get('nice_name')==name]
assert len(cs)<=1
cid=cs[0]['id'] if cs else api('POST','/nginx/certificates',{'provider':'other','nice_name':name,'domain_names':hosts,'meta':{}},token)['id']
boundary='buildapps-'+secrets.token_hex(16);body=b''
for n,p in [('certificate',cert),('certificate_key',key)]+([('intermediate_certificate',chain)] if chain else []):
    body+=f'--{boundary}\r\nContent-Disposition: form-data; name="{n}"; filename="{n}.pem"\r\nContent-Type: application/x-pem-file\r\n\r\n'.encode()+p.read_bytes()+b'\r\n'
body+=f'--{boundary}--\r\n'.encode()
api('POST',f'/nginx/certificates/{cid}/upload',body,token,'multipart/form-data; boundary='+boundary)
for host in hosts:
    v=[x for x in existing if x.get('domain_names')==[host]];assert len(v)==1
    payload={'certificate_id':cid,'ssl_forced':True,'http2_support':True,'hsts_enabled':False}
    api('PUT',f'/nginx/proxy-hosts/{v[0]["id"]}',payload,token)
run('docker','compose','exec','-T','proxy','nginx','-t')
(root/'compose.override.yaml').write_text('services:\n  proxy:\n    ports:\n      - "80:80"\n      - "443:443"\n')
run('docker','compose','up','-d','proxy')
time.sleep(5)
# Validate SNI/route with exact certificate and no public DNS dependency.
ctx=ssl.create_default_context()
expected=ssl.PEM_cert_to_DER_cert(cert.read_text())
paths={'lab':'/','portainer':'/api/status','proxy':'/','drive':'/status.php','remote':'/','monitor':'/'}
for host in hosts:
    for i in range(4):
        try:
            with socket.create_connection(('127.0.0.1',443),timeout=15) as sock:
                with ctx.wrap_socket(sock,server_hostname=host) as tls:
                    assert tls.getpeercert(binary_form=True)==expected
                    tls.sendall(f'GET {paths[host.split(".")[0]]} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n'.encode())
                    line=tls.recv(2048).split(b'\r\n',1)[0];code=int(line.split()[1]);assert 200<=code<400
                    print(host,'origin HTTPS',code);break
        except Exception:
            if i==3:raise RuntimeError('HTTPS test failed: '+host) from None
            time.sleep(3)
print('ALL_SERVICE_TLS_VERIFIED')
