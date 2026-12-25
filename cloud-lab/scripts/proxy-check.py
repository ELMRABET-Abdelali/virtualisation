#!/usr/bin/env python3
"""Runs only on lab compute; configures and tests NPM without exposing origin ports."""
import http.client, json, os, pathlib, secrets, subprocess, time
import urllib.request, urllib.error
os.umask(0o077)
ROOT=pathlib.Path("/opt/buildapps")
BASE="http://127.0.0.1:8181/api"
CRED=ROOT/'secrets/npm-admin-password'
PENDING=ROOT/'secrets/npm-admin-password.pending'
NPM_ID="admin@example.com"
DOMAIN=os.environ["LAB_DOMAIN"]
ROUTES={f"{prefix}.{DOMAIN}":(service,port,path) for prefix,service,port,path in json.loads((ROOT/"routes.json").read_text())}

def run(*args, **kw):
    return subprocess.run(args,check=True,**kw)
def api(method,path,body=None,token=None):
    headers={"Content-Type":"application/json"}
    if token: headers["Authorization"]="Bearer "+token
    req=urllib.request.Request(BASE+path,data=json.dumps(body).encode() if body is not None else None,headers=headers,method=method)
    try:
        with urllib.request.urlopen(req,timeout=25) as r:
            raw=r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"NPM {method} {path}: HTTP {e.code}") from None
def login(password):
    return api("POST","/tokens",{"identity":NPM_ID,"secret":password})["token"]
def main():
    os.chdir(ROOT)
    CRED.parent.mkdir(mode=0o700,exist_ok=True)
    run("docker","compose","--profile","drive","--profile","desktop","ps")
    run("docker","compose","exec","-T","proxy","nginx","-t")
    # Existing administrator credentials are never replaced if unknown.
    if CRED.exists(): password=CRED.read_text().strip(); token=login(password)
    elif PENDING.exists():
        password=PENDING.read_text().strip()
        try: token=login(password)
        except RuntimeError:
            token=login("changeme")
            api("PUT","/users/me/auth",{"type":"password","current":"changeme","secret":password},token)
            token=login(password)
        PENDING.replace(CRED)
    else:
        token=login("changeme")
        password=secrets.token_urlsafe(32)
        PENDING.write_text(password+"\n")
        api("PUT","/users/me/auth",{"type":"password","current":"changeme","secret":password},token)
        token=login(password)
        PENDING.replace(CRED)
        print("Replaced initial NPM password; stored root-only on compute.")
    # Optional password supplied via a private GitHub secret, never a workflow input.
    requested=os.environ.get("BUILDAPPS_NPM_PASSWORD","")
    if requested and requested!=password:
        if not 12<=len(requested)<=64: raise RuntimeError("NPM password must be 12-64 characters")
        PENDING.write_text(requested+"\n")
        api("PUT","/users/me/auth",{"type":"password","current":password,"secret":requested},token)
        token=login(requested)
        PENDING.replace(CRED)
        print("Applied requested NPM password without printing it.")
    existing=api("GET","/nginx/proxy-hosts",token=token)
    for hostname,(service,port,path) in ROUTES.items():
        matches=[h for h in existing if hostname in h.get("domain_names",[])]
        if matches:
            h=matches[0]
            if len(matches)!=1 or h.get("domain_names")!=[hostname] or h.get("forward_host")!=service or h.get("forward_port")!=port or h.get("forward_scheme")!="http" or not h.get("enabled"):
                raise RuntimeError(f"Existing proxy host {hostname} differs, refusing to overwrite")
            print("Reused:",hostname)
        else:
            cfg={"domain_names":[hostname],"forward_scheme":"http","forward_host":service,"forward_port":port,
              "certificate_id":0,"ssl_forced":False,"hsts_enabled":False,"hsts_subdomains":False,
              "http2_support":False,"allow_websocket_upgrade":True,"block_exploits":False,"caching_enabled":False,
              "access_list_id":0,"advanced_config":"","locations":[],"meta":{},"enabled":True}
            result=api("POST","/nginx/proxy-hosts",cfg,token)
            print("Created:",hostname,"->",service,port,"online",result.get("meta",{}).get("nginx_online"))
    run("docker","compose","exec","-T","proxy","nginx","-t")
    proxy_id=run("docker","compose","ps","-q","proxy",capture_output=True,text=True).stdout.strip()
    ip=run("docker","inspect","-f","{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",proxy_id,capture_output=True,text=True).stdout.strip()
    # Keep Nextcloud's forwarded protocol correct without trusting public addresses.
    run("docker","compose","--profile","drive","exec","-T","-u","www-data","nextcloud","php","occ","config:system:set","trusted_proxies","0","--value="+ip)
    run("docker","compose","--profile","drive","exec","-T","-u","www-data","nextcloud","php","occ","config:system:set","overwriteprotocol","--value=https")
    run("docker","compose","--profile","drive","exec","-T","-u","www-data","nextcloud","php","occ","config:system:set","overwrite.cli.url","--value=https://drive."+DOMAIN+"")
    # Check reverse proxy with correct Host header over its private Docker address.
    def test(host,path):
        conn=http.client.HTTPConnection(ip,80,timeout=15)
        try:
            conn.request("GET",path,headers={"Host":host,"X-Forwarded-Proto":"https"})
            r=conn.getresponse()
            return r.status,r.read(65536)
        finally: conn.close()
    failures=[]
    for host,(_,_,path) in ROUTES.items():
        response=None
        for i in range(4):
            try:
                code,body=test(host,path)
                response=code
                if 200<=code<400: break
            except (OSError,http.client.HTTPException):
                response=None
            if host.startswith("portainer.") and i==0:
                # Portainer initial setup times out when not initialized. A restart
                # reopens its private onboarding window, without resetting data.
                run("docker","compose","restart","portainer")
            time.sleep(5)
        print(f"Reverse proxy {host}{path}: HTTP {response}")
        if response is None or not 200<=response<400: failures.append(host)
        if host.startswith("drive.") and response==200:
            status=json.loads(body); print("Nextcloud installed:",status.get("installed"),"maintenance:",status.get("maintenance"))
            if status.get("installed") is not True or status.get("maintenance") is True: failures.append(host)
    if failures: raise RuntimeError("Proxy test failed: "+", ".join(failures))
    print("All six private virtual hosts respond.")
if __name__=="__main__": main()
