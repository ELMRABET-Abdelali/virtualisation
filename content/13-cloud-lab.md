# TP Cloud privé : deux VM, Docker, RAID et accès web

**Objectif :** construire une infrastructure complète sur Akamai en quatre heures, comprendre précisément les fichiers qui la pilotent, puis pouvoir la supprimer et la reproduire avec ses propres adresses et mots de passe.

[Télécharger le kit ZIP (scripts, Compose et README)](https://virtualisation.vercel.app/downloads/buildapps-cloud-lab.zip) · [Consulter les fichiers sources](https://github.com/ELMRABET-Abdelali/virtualisation/tree/main/cloud-lab)

> Validation : le laboratoire initial a été déployé le 25 décembre 2026. RAID1, NFS, persistance Docker, six routes et cinq authentifications natives ont été vérifiés. Une écriture dans NAS Documents, une session graphique Ubuntu XFCE via Guacamole et les sept moniteurs Kuma ont également été vérifiés sur le laboratoire existant. Le kit portable ci-dessous reprend ce fonctionnement avec un domaine paramétrable et Certbot (DNS non proxifié) ; cette variante doit être répétée sur deux nouvelles VM avant de la considérer comme validée de bout en bout. Aucun secret réel n'est publié.

## 1. Architecture et résultats attendus

Le navigateur utilise HTTPS vers la VM compute. Nginx Proxy Manager (NPM) lit le nom de domaine et dirige la requête vers le conteneur associé sur le réseau Docker. La VM stockage exporte les dossiers du RAID par NFS et Samba. Le bureau Ubuntu est un conteneur, pas une troisième VM.

```text
Navigateur
   | HTTPS (443)
DNS -> VM 1 : Ubuntu 24.04 / Docker
   | Nginx Proxy Manager
   +-- Portainer  :9000
   +-- Nextcloud  :80 ---- PostgreSQL (volume local)
   +-- Guacamole :8080 -> guacd -> Ubuntu XFCE :3389
   +-- Uptime Kuma :3001
   +-- nginx / site de test :80
   |
   | NFS privé TCP 2049
VM 2 : Debian 12 / mdadm / Samba
   /srv/buildapps  (ext4)
   RAID1 (50 Go + 50 Go = environ 50 Go utiles)
   +-- documents (UID 33) -> Nextcloud et Samba
   +-- app-data (UID 1000) -> volume partagé Docker
```

## 2. Préparer les deux VM dans Akamai Cloud Manager

- Créer un VPC et un sous-réseau dans une région compatible Block Storage, par exemple 10.20.0.0/24.
- VM 1 : Ubuntu 24.04, 8 Go RAM, IP privée exemple 10.20.0.10.
- VM 2 : Debian 12, 4 Go RAM, IP privée exemple 10.20.0.20.
- Attacher **deux volumes neufs de 50 Go** à la VM 2. Ne jamais utiliser le disque système.
- SSH 22 depuis votre IP administrateur seulement ; 80/443 publics sur la VM 1 ; NFS 2049 uniquement depuis l'IP privée de VM 1 vers VM 2 ; Samba 445 uniquement si client privé autorisé. Ne pas ouvrir RDP 3389, NFS ou les ports de gestion Docker sur Internet.
- Vérifier les prix de la région et le crédit avant de créer les VM. Une VM arrêtée peut rester facturée.

Il n'est pas nécessaire de fournir une clé API Akamai, un token Cloudflare ou un secret GitHub. Chaque étudiant utilise son propre compte et son domaine.

## 3. VM 2 : stockage en une commande

Se connecter en SSH sur Debian. Cloner le dépôt public :

```bash
sudo apt-get update
sudo apt-get install -y git
git clone https://github.com/ELMRABET-Abdelali/virtualisation.git
cd virtualisation/cloud-lab
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS
ls -l /dev/disk/by-id/
```

Remplacer les deux chemins ci-dessous par les identifiants exacts des volumes neufs, et l'IP par l'IP privée de la VM compute.

```bash
sudo bash install-storage.sh /dev/disk/by-id/REPLACE_VOLUME_A /dev/disk/by-id/REPLACE_VOLUME_B 10.20.0.10
```

Le script affiche les disques et exige le mot CREATE-EMPTY-RAID. Il refuse les disques signés ou montés. Pour la même grappe déjà configurée, REUSE-RAID préserve les données.

### Ce que fait scripts/storage.sh

| Commande / fichier | Explication |
|---|---|
| mdadm --create ... --level=1 | miroir des deux volumes |
| mkfs.ext4 -L buildapps-raid | système de fichiers sur le RAID, pas sur chaque disque |
| /etc/fstab | montage persistant par UUID |
| /etc/mdadm/mdadm.conf | identification de la grappe |
| /etc/exports.d/buildapps.exports | NFS autorisé uniquement pour l'IP compute |
| /etc/samba/smb.conf | partage documents, compte labshare |
| /srv/buildapps/documents | fichiers accessibles via Nextcloud et SMB |
| /srv/buildapps/app-data | stockage partagé de test pour Docker |

Vérifier :

```bash
cat /proc/mdstat
findmnt /srv/buildapps
sudo exportfs -v
sudo cat /root/.buildapps-smb-password
```

Le résultat [UU] indique les deux membres actifs. Le mot de passe généré pour labshare reste sur la VM stockage. Sous Windows, un client relié au réseau privé ou un VPN peut utiliser le chemin \\IP_PRIVEE_NAS\documents. Pas de SMB public.

## 4. VM 1 : Docker, conteneurs, comptes

Se connecter en SSH sur Ubuntu. Cloner le même dépôt :

```bash
sudo apt-get update
sudo apt-get install -y git
git clone https://github.com/ELMRABET-Abdelali/virtualisation.git
cd virtualisation/cloud-lab
sudo bash install-compute.sh example.com 10.20.0.20
```

Remplacer example.com par votre domaine (ou group1.example.com pour un groupe d'étudiants) et l'IP par l'IP privée du NAS. Le script installe Docker Engine et Compose, génère les secrets, configure les bases, monte NFS, démarre les applications, initialise leurs comptes et prépare les routes. La construction du bureau peut prendre quelques minutes. Si seuls les exemples optionnels échouent, relancer sudo bash /opt/buildapps/setup-examples.sh après avoir consulté les logs ; les cinq comptes principaux restent disponibles.

### Le lien stockage–Docker

Le fichier stacks/compose.yaml définit des volumes locaux Docker ordinaires pour PostgreSQL, les paramètres d'application et les données internes. Deux volumes utilisent en revanche NFS. Extrait :

```yaml
volumes:
  documents:
    driver: local
    driver_opts:
      type: nfs
      o: "addr=${NAS_IP},nfsvers=4,rw,hard"
      device: ":/srv/buildapps/documents"
```

Dans le service Nextcloud :

```yaml
volumes:
  - nextcloud-data:/var/www/html
  - documents:/mnt/shared-documents
```

Le volume documents n'est pas une copie : il pointe sur le NAS. Les bases restent sur les disques locaux de VM 1. Le script examples.py ajoute le dossier NAS Documents à Nextcloud avec la commande occ files_external:create. Les permissions sont cohérentes avec l'utilisateur www-data (UID 33). La persistance est vérifiée avec deux conteneurs éphémères.

## 5. DNS, reverse proxy et HTTPS

Dans Cloudflare DNS, créer six entrées A (DNS uniquement, nuage gris) vers **l'IP publique de VM 1** : lab, proxy, portainer, drive, remote et monitor. Pour group1.example.com, créer les six noms sous group1. Attendre la résolution DNS et vérifier le pare-feu TCP 80/443.

```bash
sudo bash /opt/buildapps/publish-https.sh vous@example.com
```

Certbot prouve le contrôle des noms via HTTP-01, puis le script tls.py installe le certificat dans NPM et active 80/443. C'est la méthode portable sans token Cloudflare. Le laboratoire original utilise une autre méthode : Cloudflare proxifié et un certificat Origin CA avec TLS strict.

### La configuration des routes est routes.json

| Nom | Service Docker | Port interne | Usage |
|---|---|---|---|
| lab | website | 80 | site de démonstration |
| proxy | proxy | 81 | interface NPM |
| portainer | portainer | 9000 | gestion des conteneurs |
| drive | nextcloud | 80 | fichiers |
| remote | guacamole | 8080 | accès graphique |
| monitor | kuma | 3001 | supervision |

Extrait :

```json
[
  ["lab", "website", 80, "/"],
  ["portainer", "portainer", 9000, "/api/status"]
]
```

L'adresse IP du conteneur peut changer ; le DNS interne Docker résout le nom du service. Le script proxy-check.py appelle l'API locale de NPM, qui génère ses fichiers nginx (visibles dans /data/nginx/proxy_host/). Ne pas modifier directement ce fichier généré. Pour ajouter un service : Compose + routes.json + DNS + nouveau certificat. Voir README pour les étapes et les commandes.

## 6. Récupérer les liens et mots de passe

Sur la VM compute :

```bash
sudo bash /opt/buildapps/show-credentials.sh
```

Le fichier /opt/buildapps/secrets/service-passwords.json est généré localement ; l'outil affiche les liens, comptes et mots de passe. Il n'existe aucun mot de passe commun aux étudiants.

| Service | URL (exemple) | Utilisateur |
|---|---|---|
| NPM | https://proxy.example.com | admin@example.com |
| Portainer | https://portainer.example.com | admin |
| Nextcloud | https://drive.example.com | buildadmin |
| Guacamole | https://remote.example.com | guacadmin |
| Kuma | https://monitor.example.com | admin |
| Site de test | https://lab.example.com | Aucun |

## 7. Expériences concrètes

### Expérience A — NAS + Nextcloud

Ouvrir Nextcloud, sélectionner NAS Documents, téléverser un petit fichier. Sur le NAS :

```bash
sudo ls -l /srv/buildapps/documents
```

Expliquer pourquoi le fichier reste disponible hors du conteneur. Une copie Windows via SMB nécessite une connexion privée. RAID1 protège contre la perte d'un membre dans ce modèle, mais pas contre suppression, corruption ou perte du NAS : ce n'est pas une sauvegarde.

### Expérience B — Guacamole

Ouvrir remote, se connecter et cliquer Ubuntu XFCE desktop. Guacamole est la passerelle web ; guacd ouvre une connexion RDP vers desktop:3389. Le conteneur desktop contient Ubuntu, XFCE et XRDP. L'utilisateur student ouvre une session sans devoir installer un client RDP sur son poste. Le mot de passe du bureau est généré localement et renseigné dans la connexion. Le port 3389 n'est pas exposé. Observer la persistance du dossier home au redémarrage du conteneur.

### Expérience C — Kuma et Portainer

Kuma ne gère pas les conteneurs : il contrôle leur disponibilité. Il teste HTTP pour les services web et TCP pour le bureau et NFS. Le moniteur Nextcloud envoie l’en-tête Host drive.VOTRE_DOMAINE, car Nextcloud vérifie le nom d’hôte. Dans Portainer, arrêter le conteneur website (uniquement celui-là), attendre le changement du moniteur Demo website, puis redémarrer et attendre le retour au vert. Ajouter ensuite un moniteur public HTTPS pour lab.example.com : comparer la supervision interne à celle de l'accès externe. Le petit site nginx est volontairement plus simple que WordPress, qui pourra constituer un TP suivant.

## 8. Les fichiers du kit

| Fichier | Rôle |
|---|---|
| install-storage.sh | point d'entrée Debian et vérification des disques |
| scripts/storage.sh | RAID, montage, exports NFS, Samba |
| install-compute.sh | point d'entrée Ubuntu, secrets, orchestration |
| scripts/compute.sh | installation officielle Docker |
| stacks/compose.yaml | images, dépendances, volumes, ports |
| routes.json | correspondance sous-domaine / service / port |
| scripts/proxy-check.py | configure NPM et vérifie les routes locales |
| scripts/service-admin.py | initialise et teste les cinq comptes |
| desktop/Dockerfile + start.sh | fabrique et démarre le bureau |
| scripts/examples.py + setup-examples.sh | NAS dans Nextcloud, Guacamole, Kuma ; relance indépendante |
| publish-https.sh + scripts/tls.py | Certbot, certificat et accès HTTPS |
| show-credentials.sh | affiche les secrets propres à votre installation |
| verify.sh | contrôles techniques |

[README complet en anglais, commandes et dépannage](https://github.com/ELMRABET-Abdelali/virtualisation/blob/main/cloud-lab/README.md)

## 9. Vérification et nettoyage

Sur compute :

```bash
sudo bash /opt/buildapps/verify.sh
cd /opt/buildapps
sudo docker compose ps
sudo docker compose logs --tail=30 website
```

Avant suppression : sauvegarder les fichiers et exporter les bases si nécessaire. Dans Cloud Manager, supprimer uniquement les deux VM du TP, les deux volumes dédiés, le pare-feu et le VPC dédiés si aucun autre service ne les utilise. Supprimer les six entrées DNS correspondantes. Confirmer l'absence de ressources facturables. Les données sont perdues définitivement sans sauvegarde. Recréer les VM et les volumes pour une autre session ; le même kit génère de nouveaux secrets.

## 10. Déroulé 4 heures

| Temps | Objectif |
|---|---|
| 30 min | VPC, VM, IP publiques et privées, volumes |
| 45 min | RAID1, système de fichiers, Samba, NFS |
| 45 min | Docker et Compose, volumes, réseau et secrets |
| 45 min | DNS, NPM, HTTPS |
| 45 min | Nextcloud, bureau Ubuntu, monitoring et panne contrôlée |
| 30 min | Vérification, modification de configuration, nettoyage et reproduction |
