# Two-VM private cloud — Akamai hands-on workshop

This public kit contains no API keys, passwords, real IP addresses or origin private keys. It is for **new disposable lab VMs**, not production or shared multi-tenant hosting. The original two-VM lab, RAID, NFS, reverse proxy routes and five native administrator accounts were verified on Akamai on 25 December 2026. The shared NAS Documents write, actual Ubuntu XFCE session through Guacamole and all seven Kuma checks were also verified on that running deployment. This reusable manual-DNS/Let's Encrypt variant is derived from that deployment; a fresh independent rebuild and ACME issuance must still be rehearsed. The live lab used a Cloudflare Origin certificate and proxied DNS. Do not mistake a static code check for a fresh deployment test.

## 1. Create the machines (no API required)

In the Akamai Cloud Manager, select the same region supporting VPC and Block Storage. Create one VPC and subnet, e.g. 10.20.0.0/24.
- VM 1: Ubuntu 24.04, approximately 8 GB RAM, public IP, VPC private IP (e.g. 10.20.0.10).
- VM 2: Debian 12, approximately 4 GB RAM, public IP for SSH, VPC private IP (e.g. 10.20.0.20).
- Attach two **new empty equal-size** 50 GB Block Storage volumes to VM 2. OS disk is separate. RAID 1 provides about 50 GB usable, not 100 GB. RAID is not a backup.
- Cloud Firewall: SSH TCP 22 from your own public IP only; VM 1 TCP 80/443 from Internet for DNS-only ACME and HTTPS; VM 2 TCP 2049 only from VM 1's private IP; TCP 445 only from trusted private clients if you need SMB. No public SMB, NFS, RDP, database, Docker socket or container admin ports. Use outbound access for apt, container registries, DNS, certificates. Confirm VPC firewall support and rules on both machines. Do not expose port 81, 9000, 3389, 3001 or 8088. Use a single lab operator.
- Check current regional prices, eligible credits and billing. Powering off does not necessarily stop charges; delete unused resources.

## 2. VM 2: storage first

SSH to the storage VM. Install Git, clone the public repository, then enter the kit.

```bash
sudo apt-get update
sudo apt-get install -y git
git clone https://github.com/ELMRABET-Abdelali/virtualisation.git
cd virtualisation/cloud-lab
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS
ls -l /dev/disk/by-id/
```

Identify the **two actual stable volume paths**, not the boot disk. Replace all three examples using your own values:

```bash
sudo bash install-storage.sh /dev/disk/by-id/REPLACE_VOLUME_A /dev/disk/by-id/REPLACE_VOLUME_B 10.20.0.10
```

Read the disk list; type CREATE-EMPTY-RAID only if both are new empty volumes. A rerun on the exact same array requires REUSE-RAID. The script will refuse unexpected signatures/mounts/members rather than wipe an existing disk. It writes the RAID filesystem mount to /etc/fstab using UUID, persists the mdadm array, creates folders, configures NFS and Samba and generates the SMB password.

```bash
cat /proc/mdstat
findmnt /srv/buildapps
sudo exportfs -v
sudo cat /root/.buildapps-smb-password
```

SMB user: labshare. From a private/VPN-connected Windows client use \\NAS_PRIVATE_IP\documents. Never open SMB to the Internet. A Windows PC outside the VPC needs a VPN or appropriate private connectivity; it cannot directly reach 10.x.x.x. On the NAS, documents are owned by UID 33 and app-data by UID 1000; the single-user Samba share maps to UID 33.

## 3. VM 1: Docker and applications

SSH to compute. Clone the same public code. Replace example.com and 10.20.0.20 with your own domain and NAS private IP. For a class, use a distinct subdomain per group (e.g. group1.example.com) as the BASE_DOMAIN, with all six hostnames below that base.

```bash
sudo apt-get update
sudo apt-get install -y git
git clone https://github.com/ELMRABET-Abdelali/virtualisation.git
cd virtualisation/cloud-lab
sudo bash install-compute.sh example.com 10.20.0.20
```

It installs Docker, copies the source into /opt/buildapps, creates a root-only .env, generates unique application and database passwords, initializes Guacamole SQL, mounts NFS via Docker local volume, builds the desktop image, starts the stack and initializes the apps via their local interfaces. It configures Nextcloud's NAS folder, Guacamole's RDP entry, and Kuma monitors. Nothing is published until HTTPS step. Building the desktop can take several minutes. Do not delete /opt/buildapps/secrets for a rerun. It also checks the NFS proof file in two independent containers. If a core service fails, inspect its logs and rerun the same command; do not erase volumes. If only optional examples fail, retry with sudo bash /opt/buildapps/setup-examples.sh; HTTPS can still be configured after all five accounts pass.

```bash
sudo bash /opt/buildapps/show-credentials.sh
sudo bash /opt/buildapps/verify.sh
```

The generated file is /opt/buildapps/secrets/service-passwords.json (mode 600); the RDP password is /opt/buildapps/secrets/desktop-password. DB credentials are in root-only /opt/buildapps/.env. These stay on your VM, not GitHub or Vercel. The display lists exact URLs, usernames and passwords. Keep them private and rotate or destroy after the lab. The NAS SMB password is generated separately on VM 2.

## 4. Domain & HTTPS

Cloudflare or another DNS provider: create six A records to **VM 1's public IPv4**: lab, proxy, portainer, drive, remote, monitor. Use DNS only (grey cloud) for this portable version; do not create the records on VM 2. Make sure A resolves correctly and no stale AAAA points elsewhere. Allow TCP 80/443. Run:

```bash
sudo bash /opt/buildapps/publish-https.sh YOUR_EMAIL@example.com
```

Certbot uses HTTP-01 standalone on port 80 to get one public certificate covering the six exact names. scripts/tls.py uploads the certificate to Nginx Proxy Manager via localhost, associates it with all six defined hosts, publishes only 80 and 443 via a Compose override, and verifies TLS/hostname and upstream HTTP. For a short workshop this certificate is enough. For longer operation repeat the same command before expiry, accepting a brief reverse-proxy interruption; do not assume the system Certbot timer can renew while NPM occupies 80. For proxied Cloudflare mode, the live project used a Cloudflare Origin CA certificate and strict origin TLS; that is a separate option, not required for the DNS-only kit.

## 5. What you will see

| URL prefix | Native username | Docker target |
|---|---|---|
| lab | None | website:80 |
| proxy | admin@example.com | proxy:81 |
| portainer | admin | portainer:9000 |
| drive | buildadmin | nextcloud:80 |
| remote | guacadmin | guacamole:8080 |
| monitor | admin | kuma:3001 |

The hostname mapping is in routes.json, not six custom host installations. NPM creates its own nginx config through its API; inspect it under /data/nginx/proxy_host/ inside proxy. Do not manually edit these generated config files. To add a new application, first add it to stacks/compose.yaml, then add its hostname, service name, internal port and test path to routes.json, copy updated route/Compose files to /opt/buildapps, re-run proxy-check.py with exported LAB_DOMAIN, and request a new certificate covering the new name. For the default TLS script, update its list of names too. For custom certificate use, edit scripts/tls.py carefully. For existing hosts whose target changes, change via NPM UI; the script deliberately refuses to overwrite mismatches.

## 6. What happens in each file

| File | Responsibility |
|---|---|
| install-storage.sh | checks OS & fresh-volume confirmation, calls storage.sh |
| scripts/storage.sh | mdadm RAID1, ext4, fstab, NFS exports, Samba |
| install-compute.sh | installs and coordinates services, generates secrets, verifies readiness |
| scripts/compute.sh | official Docker apt repo and engine/Compose setup |
| stacks/compose.yaml | container images, internal ports, volumes, dependencies |
| routes.json | readable hostname → Docker DNS service → port |
| scripts/proxy-check.py | NPM login/route API, Nextcloud trusted proxy, private HTTP checks |
| scripts/service-admin.py | native account creation/reset and authentication tests |
| desktop/Dockerfile, start.sh | Ubuntu/XFCE/XRDP desktop container, private RDP |
| scripts/examples.py, setup-examples.sh | NAS Documents in Nextcloud, RDP connection and Kuma monitors; separately retryable |
| publish-https.sh, scripts/tls.py | DNS-01-free HTTP-01 ACME, upload and configure TLS |
| show-credentials.sh | reads generated credentials locally |
| verify.sh | checks Compose, NFS persistence, nginx configuration and account marker |

## 7. Three experiments that explain the architecture

**Storage:** log in to Nextcloud; click NAS Documents. Upload a small text file there. On VM 2 run sudo ls -l /srv/buildapps/documents. A file there lives on RAID1, not inside the Nextcloud container. The separate Nextcloud data directory and PostgreSQL database stay on Docker named volumes on VM 1. Docker NFS local volume documents maps NAS:/srv/buildapps/documents to /mnt/shared-documents. app-data uses UID 1000 and is an independent test. No database files are on NFS. If another client changes external files, refresh/rescan Nextcloud as appropriate; avoid simultaneous edits.

**Remote desktop:** log in to Guacamole, click Ubuntu XFCE desktop. Guacamole is a browser gateway, not the desktop itself. Browser → NPM → Guacamole → guacd → desktop container:3389 over Docker network. The desktop user is student; credentials are stored locally and configured on the connection. RDP is never published to the Internet. Desktop is a lab container, not a separate VM or a secure multi-tenant server. Its home volume persists across container restarts. If the connection fails, inspect docker compose logs desktop guacd guacamole. Ubuntu XFCE package build and actual remote login should be tested on your specific host.

**Monitoring:** log in to Kuma and inspect the monitors. They check HTTP services and TCP ports, not their internal application data. The Nextcloud check sends the trusted Host header drive.YOUR_DOMAIN while connecting to the internal Docker service. In Portainer, stop the website container. Wait 1–3 minutes (interval/retries), observe the red Demo website monitor, then restart website and observe green. Kuma monitors; Portainer manages. Add an external HTTPS monitor for https://lab.YOUR_DOMAIN if you want to test the public DNS/TLS path too. The nginx test website is deliberately simpler than WordPress; WordPress with MariaDB can be a later lesson.

## 8. Change and repeat

For a new lab create new VMs and empty volumes, choose your domain and private IPs; run the same scripts. If you change a domain or NAS IP on an existing installation, use a fresh lab instead of editing live state blindly. Always inspect existing config and backups before any destructive command.

Pause applications without deleting data:
```bash
cd /opt/buildapps
sudo docker compose stop
```

Start again:
```bash
cd /opt/buildapps
sudo docker compose up -d
```

To fully dispose of the lab, after exporting important files/DBs and recording the resource labels, delete the six lab DNS records (ONLY those for this lab), delete both Akamai VMs, detach/delete the two lab volumes, delete the dedicated firewall and VPC/subnet after checking no other resources depend on them. Delete via Cloud Manager rather than a broad destructive command. Verify the resource lists and billing afterwards. This removes data permanently; never run on a production environment. The next student can re-create it from the public kit and get entirely new passwords. Do not delete the public repository.

## Troubleshooting

- NFS permission denied: verify VM private IP, cloud rules for 2049, exportfs -v, RAID mount and UID 33/1000.
- DNS/HTTPS: check all six A records, stale AAAA, port 80, exact hostnames, certbot logs, NPM routes.
- 502: docker compose ps; docker compose logs SERVICE; verify service name/internal port matches routes.json.
- Portainer first run: startup setup token required; service-admin.py uses the latest local token without exposing it, then logs in.
- Nextcloud: docker compose exec -u www-data nextcloud php occ status; files_external:list.
- Guacamole: docker compose logs desktop guacd guacamole. Verify RDP listener on Docker network.
- Kuma: if a socket-based monitor was not added, manually click Add New Monitor and supply the Docker service URL/port from the examples script.
