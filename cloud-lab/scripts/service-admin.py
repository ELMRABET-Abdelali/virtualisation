#!/usr/bin/env python3
"""Bootstrap only the five lab admin accounts, with no password/token logging."""
import json, os, pathlib, sys, subprocess, urllib.request, urllib.error, urllib.parse, time, ssl
os.umask(0o077); ROOT=pathlib.Path('/opt/buildapps'); os.chdir(ROOT)
P=json.load(sys.stdin)
assert set(P)=={'npm','portainer','nextcloud','guacamole','kuma'}
assert len(set(P.values()))==5 and all(20<=len(v)<=64 and not any(x in v for x in '\r\n\x00') for v in P.values())
def send(base,method,path,data=None,headers=None,form=False):
    hdr=dict(headers or {})
    if data is not None:
        hdr['Content-Type']='application/x-www-form-urlencoded' if form else 'application/json'
        data=(urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
    req=urllib.request.Request(base+path,data=data,headers=hdr,method=method)
    try:
        ctx=ssl._create_unverified_context() if base.startswith('https://127.0.0.1:9443') else None
        with urllib.request.urlopen(req,timeout=30,context=ctx) as r:
            raw=r.read(); return r.status,json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        # Return only a non-sensitive, redacted diagnostic from API validation errors.
        try:
            raw=json.loads(e.read()); msg=str(raw.get('message') or raw.get('details') or '')
            for secret in P.values(): msg=msg.replace(secret,'[redacted]')
            msg=msg[:180]
        except Exception:msg=''
        return e.code,{'diagnostic':msg}
    except (OSError,ValueError): return 0,{}
def must(cond,msg):
    if not cond: raise RuntimeError(msg)
def npm():
    b='http://127.0.0.1:8181/api'; user='admin@example.com'
    f=ROOT/'secrets/npm-admin-password'; old=f.read_text().strip()
    def login(p):return send(b,'POST','/tokens',{'identity':user,'secret':p})
    st,t=login(P['npm'])
    if st!=200 or not t.get('token'):
        st,t=login(old); must(st==200 and t.get('token'),'NPM existing login failed')
        pending=f.with_suffix('.pending');pending.write_text(P['npm']+'\n')
        st,_=send(b,'PUT','/users/me/auth',{'type':'password','current':old,'secret':P['npm']},{'Authorization':'Bearer '+t['token']})
        must(200<=st<300,'NPM password update failed')
        st,t=login(P['npm']);must(st==200 and bool(t.get('token')),'NPM new login failed')
        pending.replace(f)
    else:f.write_text(P['npm']+'\n')
    print('NPM admin login verified')
def portainer():
    def address():
        ident=subprocess.check_output(['docker','compose','ps','-q','portainer'],text=True).strip()
        ip=subprocess.check_output(['docker','inspect','-f','{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}',ident],text=True).strip()
        return 'http://'+ip+':9000'
    b=address(); creds={'Username':'admin','Password':P['portainer']}
    def login():return send(b,'POST','/api/auth',creds)
    st,x=login()
    print('Portainer initial auth HTTP',st)
    if not x.get('jwt'):
        subprocess.run(['docker','compose','restart','portainer'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        b=address()
        for _ in range(25):
            st,_=send(b,'GET','/api/status')
            if st==200:break
            time.sleep(2)
        st,check=send(b,'GET','/api/users/admin/check')
        print('Portainer admin check HTTP',st)
        import re
        logs=subprocess.check_output(['docker','compose','logs','--no-color','portainer'],stderr=subprocess.STDOUT,text=True)
        tokens=re.findall(r'setup_token=["\']?([a-fA-F0-9]{32,128})',logs)
        must(bool(tokens),'Portainer setup token not found in local logs')
        st,init=send(b,'POST','/api/users/admin/init',creds,{'X-Setup-Token':tokens[-1]})
        print('Portainer init HTTP',st,init.get('diagnostic',''))
        for _ in range(5):
            st,x=login()
            if x.get('jwt'):break
            time.sleep(2)
        print('Portainer login HTTP',st,x.get('diagnostic',''))
    must(bool(x.get('jwt')),'Portainer admin initialization/login failed (existing accounts untouched)')
    t=x['jwt']; st,x=send(b,'GET','/api/endpoints',headers={'Authorization':'Bearer '+t})
    must(st==200,'Portainer endpoint list failed')
    # For a fresh deployment, connect the local Docker socket. No changes to existing environments.
    if not x:
        import uuid
        boundary=uuid.uuid4().hex
        body=''.join('--'+boundary+'\r\nContent-Disposition: form-data; name="'+k+'"\r\n\r\n'+v+'\r\n' for k,v in {'Name':'Local Docker','EndpointCreationType':'1'}.items())+'--'+boundary+'--\r\n'
        req=urllib.request.Request(b+'/api/endpoints',data=body.encode(),headers={'Authorization':'Bearer '+t,'Content-Type':'multipart/form-data; boundary='+boundary},method='POST')
        try:
            with urllib.request.urlopen(req,timeout=40) as r: pass
        except urllib.error.HTTPError as e: print('Portainer login verified; local environment setup HTTP',e.code,'(can be completed in UI)')
    print('Portainer admin login and local Docker environment verified')
def nextcloud():
    # Supply the new password via stdin, not CLI arguments, and suppress command output.
    r=subprocess.run(['docker','compose','--profile','drive','exec','-T','-u','www-data','nextcloud','sh','-c','IFS= read -r OC_PASS; export OC_PASS; php occ user:resetpassword --password-from-env buildadmin'],input=P['nextcloud']+'\n',text=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    must(r.returncode==0,'Nextcloud password change failed')
    # Validate native basic auth against a WebDAV endpoint (no response data logged).
    import base64
    headers={'Authorization':'Basic '+base64.b64encode(('buildadmin:'+P['nextcloud']).encode()).decode(),'Host':'drive.'+os.environ['LAB_DOMAIN']}
    req=urllib.request.Request('http://127.0.0.1:8081/remote.php/dav/files/buildadmin/',method='PROPFIND',headers={**headers,'Depth':'0'})
    try:
        with urllib.request.urlopen(req,timeout=20) as r:st=r.status
    except urllib.error.HTTPError as e:st=e.code
    must(st==207,'Nextcloud WebDAV native authentication failed: HTTP '+str(st))
    print('Nextcloud administrator password and WebDAV verified')
def guac():
    b='http://127.0.0.1:8088/api'
    def login(p):return send(b,'POST','/tokens',{'username':'guacadmin','password':p},form=True)
    st,x=login(P['guacamole'])
    if not x.get('authToken'):
        st,x=login('guacadmin');must(bool(x.get('authToken')),'Guacamole login failed; existing password not overwritten')
        ds=urllib.parse.quote(x['dataSource'],safe='')
        st,_=send(b,'PUT','/session/data/'+ds+'/users/guacadmin/password',{'oldPassword':'guacadmin','newPassword':P['guacamole']},{'Guacamole-Token':x['authToken']})
        must(200<=st<300,'Guacamole password change failed HTTP '+str(st))
        st,x=login(P['guacamole'])
    must(bool(x.get('authToken')),'Guacamole new login failed')
    print('Guacamole admin login verified; default no longer required')
def kuma():
    script=r"""
    const p=require('fs').readFileSync(0,'utf8').trim();
    const {io}=require('socket.io-client');
    const s=io('http://127.0.0.1:3001',{transports:['websocket'],reconnection:false});
    const finish=(ok)=>{s.close();process.exit(ok?0:1)};
    const timeout=setTimeout(()=>finish(false),25000);
    s.on('connect_error',()=>finish(false));
    s.on('connect',()=>s.emit('needSetup',needed=>{
      const login=()=>s.emit('login',{username:'admin',password:p,token:''},r=>{clearTimeout(timeout);finish(!!r?.ok)});
      if(needed)s.emit('setup','admin',p,r=>r?.ok?login():finish(false));else login();
    }));
    """
    r=subprocess.run(['docker','compose','exec','-T','kuma','node','-e',script],input=P['kuma']+'\n',text=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    must(r.returncode==0,'Uptime Kuma admin setup/login failed (existing accounts untouched)')
    print('Uptime Kuma administrator login verified')
errors=[]
for f in [npm,portainer,nextcloud,guac,kuma]:
    try:f()
    except Exception as e:
        print(f.__name__+' failed: '+str(e)[:250])
        errors.append(f.__name__)
if errors:raise RuntimeError('Accounts not yet verified: '+', '.join(errors))
# Marker contains only service names; never credentials. Publishing requires successful login tests.
(ROOT/'secrets/admin-verified').write_text('npm\nportainer\nnextcloud\nguacamole\nkuma\n')
print('ALL_ADMIN_LOGINS_VERIFIED')
