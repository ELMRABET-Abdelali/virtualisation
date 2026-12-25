#!/usr/bin/env python3
"""Configure one private RDP connection and local HTTP/TCP monitors; no public ports."""
import json, os, pathlib, socket, subprocess, sys, time, urllib.request, urllib.parse, urllib.error
os.chdir('/opt/buildapps')
p=json.load(sys.stdin)
desktop_pw=pathlib.Path('secrets/desktop-password').read_text().strip()
def request(method,path,body=None,token=None,form=False):
    headers={'Content-Type':'application/x-www-form-urlencoded' if form else 'application/json'}
    if token: headers['Guacamole-Token']=token
    data=(urllib.parse.urlencode(body) if form else json.dumps(body)).encode() if body is not None else None
    try:
        with urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8088/api'+path,data=data,headers=headers,method=method),timeout=20) as r:
            raw=r.read();return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:raise RuntimeError(f'Guacamole {method} {path}: HTTP {e.code}') from None
auth=request('POST','/tokens',{'username':'guacadmin','password':p['guacamole']},form=True)
token=auth['authToken']; path='/session/data/'+urllib.parse.quote(auth['dataSource'],safe='')+'/connections'
existing=request('GET',path,token=token)
if not any(x.get('name')=='Ubuntu XFCE desktop' for x in existing.values()):
    payload={'parentIdentifier':'ROOT','name':'Ubuntu XFCE desktop','protocol':'rdp','parameters':{'hostname':'desktop','port':'3389','username':'student','password':desktop_pw,'security':'any','ignore-cert':'true','resize-method':'display-update','color-depth':'16'},'attributes':{}}
    new=request('POST',path,payload,token)
    print('Guacamole connection created:',new.get('name','Ubuntu XFCE desktop'))
else:print('Guacamole connection already configured')
# Make the NFS volume visible as a folder in Nextcloud, not the database path.
occ=['docker','compose','--profile','drive','exec','-T','-u','www-data','nextcloud','php','occ']
subprocess.run(occ+['app:enable','files_external'],check=True)
listing=subprocess.check_output(occ+['files_external:list'],text=True)
if 'NAS Documents' not in listing:
    subprocess.run(occ+['files_external:create','/NAS Documents','local','null::null','-c','datadir=/mnt/shared-documents'],check=True)
subprocess.run(['docker','compose','--profile','drive','exec','-T','-u','www-data','nextcloud','sh','-c','test -w /mnt/shared-documents && printf "NFS shared storage works\n" > /mnt/shared-documents/lab-proof.txt'],check=True)
print('Nextcloud NAS Documents mount and write test verified')
# Kuma 1.x internal Socket.IO API: use the same client already installed in its container.
script=r"""
const p=JSON.parse(require('fs').readFileSync(0,'utf8'));
const {io}=require('socket.io-client');const s=io('http://127.0.0.1:3001',{transports:['websocket'],reconnection:false});
const call=(event,...args)=>new Promise((resolve,reject)=>{s.timeout(15000).emit(event,...args,(err,r)=>err?reject(err):resolve(r))});
let monitors={};s.on('monitorList',m=>monitors=m||{});
const specs=[
['Demo website','http://website/'],['Reverse proxy admin','http://proxy:81/'],['Portainer','http://portainer:9000/api/status'],['Nextcloud','http://nextcloud/status.php'],['Guacamole','http://guacamole:8080/'],['Ubuntu desktop',null,'desktop',3389],['NAS NFS',null,p.nas,2049]
];
s.on('connect',async()=>{try{
 const login=await call('login',{username:'admin',password:p.kuma,token:''});if(!login?.ok)throw Error('login');
 await new Promise(r=>setTimeout(r,1500));
 for(const [name,url,hostname,port] of specs){if(Object.values(monitors).some(m=>m.name===name))continue;
 const r=await call('add',{type:url?'http':'port',name,url:url||'',hostname:hostname||'',port:port||null,interval:60,retryInterval:60,maxretries:1,accepted_statuscodes:['200-299','300-399'],timeout:20,method:'GET',headers:name==='Nextcloud'?JSON.stringify({Host:'drive.'+p.domain}):'',notificationIDList:{},active:true,upsideDown:false,ignoreTls:false});
 if(!r?.ok)throw Error('add '+name);console.log('Monitor added:',name);
 } s.close();process.exit(0)
}catch(e){console.error('Monitor configuration failed');s.close();process.exit(1)}});
setTimeout(()=>process.exit(1),150000);
"""
subprocess.run(['docker','compose','exec','-T','kuma','node','-e',script],input=json.dumps({'kuma':p['kuma'],'nas':os.environ['NAS_IP'],'domain':os.environ['LAB_DOMAIN']}),text=True,check=True)
# Check the internal RDP service before claiming availability.
desktop_id=subprocess.check_output(['docker','compose','ps','-q','desktop'],text=True).strip()
for _ in range(15):
    ip=subprocess.check_output(['docker','inspect','-f','{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}',desktop_id],text=True).strip()
    try:
        if ip:
            with socket.create_connection((ip,3389),timeout=2):break
        else:time.sleep(2)
    except OSError:time.sleep(2)
else:
    subprocess.run(['docker','compose','logs','--tail=30','desktop'],check=False)
    raise RuntimeError('Desktop RDP listener not ready')
print('Desktop RDP listener reachable internally')

print('Guacamole connection and Kuma monitoring configured')
