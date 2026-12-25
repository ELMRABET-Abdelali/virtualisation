"use strict";
// L'atelier suit les dix étapes du déploiement Akamai.
const note=t=>'<p class="detail">'+t+'</p>';
const fold=(label,html)=>'<details><summary>'+label+'</summary>'+html+'</details>';
function source(file,start,end,why,high=[]){
 return fold('<code>'+file+'</code> · lignes '+start+' à '+end,note(why)+codeRows(file,start,end,high)+'<button class="secondary" data-openfile="'+file+'">Fichier complet ↗</button>')
}
const cmd=(text,vm='VM 1 · Ubuntu')=>command(text,vm)
const vm2=t=>cmd(t,'VM 2 · Debian')
const compose=t=>cmd("sudo sh -c 'cd /opt/buildapps && docker compose "+t+"'")
const problem=t=>note('<b>En cas d’écart</b>　'+t)
const check=(title,body,mono)=>result(title,body,mono)
const sequence=rows=>rows.map(([title,desc,body],i)=>action(i+1,title,desc,body||'')).join('')
function task(body,refs,rows){
 return '<div class="task-main">'+body+'</div>'+fold('Fichiers de cette étape',filePanel(refs))+fold('Détail des commandes et paramètres',explain(rows))
}
function renderIntro(){
 return architecture()+panel('Ordre de déploiement',explain([
 ['01','Préparer le réseau et les accès','Les deux machines reçoivent une adresse publique pour SSH et une adresse privée pour leurs échanges. Les scripts sont copiés sur les deux systèmes.'],
 ['02','Construire le stockage sur Debian','Le RAID 1 regroupe les deux volumes. Le système de fichiers ext4 est monté dans /srv/buildapps. NFS rend deux sous-dossiers accessibles à Ubuntu.'],
 ['03','Installer les services sur Ubuntu','Docker Compose démarre les applications, leurs bases de données et le proxy. Le partage de documents doit être accessible avant le démarrage.'],
 ['04','Publier et tester','Les six noms DNS pointent sur Ubuntu. Le proxy reçoit les requêtes HTTPS et les distribue aux services internes. On valide ensuite les accès et la persistance des fichiers.']
 ]))+panel('Périmètre des essais',note('Le déploiement Akamai a été vérifié avec Cloudflare Origin CA et le DNS proxifié. La procédure réutilisable utilise le mode DNS uniquement et Let’s Encrypt. Cette variante reste à valider sur une installation complète.')+note('Sur une infrastructure déjà installée, utilisez les contrôles de chaque étape. Les commandes de création du RAID et de publication du certificat concernent une nouvelle installation.'))+
 '<div class="config">'+parameters()+'</div>'+fold('Accès direct aux commandes automatisées',warning('Réservé aux VM neuves après vérification des volumes à l’étape 4. Le premier script peut formater les disques sélectionnés.')+express())
}
function renderNetwork(){
 return action('1','Créer le réseau privé dans Akamai Cloud Manager','Choisir une région proposant VPC et Block Storage. Créer le VPC puis un sous-réseau, par exemple 10.20.0.0/24. Associer les deux VM à ce même sous-réseau.',note('Le VPC isole les échanges entre les serveurs. Les adresses privées servent au stockage. L’adresse publique de VM 1 recevra aussi les requêtes web.'))+
 '<div class="section-label">2 · Provisionner les serveurs et les volumes</div>'+renderVMs().replace('Réseau et pare-feu','3 · Appliquer les règles de pare-feu').replace('Vos paramètres','4 · Reporter les valeurs de la console').replace('Résultat attendu','Contrôle dans Akamai')+
 note('Dans la console, comparez les IP à celles du formulaire. Vérifiez aussi les règles locales des deux systèmes. Le port 2049 de Debian doit accepter uniquement l’adresse privée d’Ubuntu. Les VM doivent pouvoir télécharger les paquets et les images.')
}
function renderGithub(){
 return sequence([
 ['Ouvrir deux sessions SSH','Depuis votre poste, ouvrez deux terminaux distincts. Le compte est placé avant @ et l’adresse publique après. Lors de la première connexion, comparez l’empreinte du serveur à celle fournie par la console.',
 command('ssh '+config.user+'@'+config.storagePublic,'Poste local · terminal A vers Debian',sshValid('storagePublic'))+
 command('ssh '+config.user+'@'+config.computePublic,'Poste local · terminal B vers Ubuntu',sshValid('computePublic'))+
 note('Les adresses 203.0.113.x sont fictives. Si nécessaire, corrigez les paramètres dans <button data-goto="vms">VM et réseau</button>.')],
 ['Identifier chaque session','Exécuter ces lignes dans les deux terminaux. hostname identifie le serveur, os-release indique sa distribution et ip affiche les interfaces IPv4.',cmd('hostname\ngrep PRETTY_NAME /etc/os-release\nip -br -4 addr','VM 2 puis VM 1')+check('Repères à conserver','Terminal A sur Debian 12, IP privée '+config.storagePrivate+'. Terminal B sur Ubuntu 24.04, IP privée '+config.computePrivate+'.')],
 ['Installer Git sur chaque machine','apt-get update actualise les listes de paquets. install ajoute Git. Si Debian est ouvert en root sans sudo, lancez d’abord apt-get update puis apt-get install -y sudo.',cmd('sudo apt-get update\nsudo apt-get install -y git','VM 2 puis VM 1')],
 ['Copier le dépôt et entrer dans le kit','cd ~ place le terminal dans le dossier personnel. git clone crée virtualisation. Si le dépôt existe déjà, passez directement au contrôle suivant.',cmd('cd ~\ngit clone '+repo,'Chaque VM · première copie uniquement')],
 ['Contrôler le répertoire de travail','Les deux scripts de départ doivent être présents. pwd affiche le chemin et git rev-parse permet de comparer la version du code sur les deux VM.',cmd('cd ~/virtualisation/cloud-lab\npwd\ngit rev-parse --short HEAD\nls -l install-storage.sh install-compute.sh scripts/ stacks/','VM 2 puis VM 1')+
 table(['Chemin dans cloud-lab','Utilisation'],[['install-storage.sh','Sur Debian, valide la sélection et appelle scripts/storage.sh.'],['install-compute.sh','Sur Ubuntu, installe Docker puis prépare /opt/buildapps.'],['stacks/compose.yaml','Déclare les services, les dépendances et les volumes.'],['routes.json','Associe les noms publics aux destinations internes.']])+check('Avant de continuer','Comparez les deux identifiants Git et revenez au terminal A. Ne lancez pas le script Ubuntu avant d’avoir contrôlé le NAS.')]
 ])+fold('Automatiser la préparation Git des deux VM',note('Ce bloc remplace les opérations 3 et 4. La condition test -d évite de cloner à nouveau un dossier existant. Elle ne met pas à jour une copie antérieure.')+cmd(cloneCmd,'Une fois par VM'))+
 source('install-storage.sh',1,16,'Le fichier vérifie Debian 12 puis transmet les trois arguments au script de stockage.',[4,7,14])+source('install-compute.sh',1,13,'La première variable reçoit le domaine et la seconde, l’adresse privée du NAS.',[5,13])
}
function renderStorage(){
 const s='scripts/storage.sh'
 return sequence([
 ['Associer les volumes Akamai aux périphériques Linux','Sur Debian, comparez les identifiants, les tailles et les points de montage avec la console. lsblk montre les disques et leurs partitions. Les liens by-id fournissent des noms stables.',
 vm2('lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS\nls -l /dev/disk/by-id/')+
 warning('Écartez le disque contenant /, toute partition, tout volume déjà utilisé et tout alias du même disque. La taille seule ne suffit pas. Sur un NAS installé, passez directement aux contrôles 5 et 6.')],
 ['Sélectionner les deux volumes vierges','Copiez les deux chemins complets sous /dev/disk/by-id/. La troisième valeur est l’adresse privée du client Ubuntu autorisé à utiliser NFS.',
 '<div class="config-fields">'+field('volumeA','Volume A','Premier disque de données')+field('volumeB','Volume B','Second disque de données')+'</div><button class="secondary" data-refresh>Actualiser la commande</button>'+note('Client NFS autorisé　<b>'+pv('computePrivate')+'</b>　<button data-goto="vms">Vérifier les adresses</button>')],
 ['Installer le NAS à la main','Sur deux disques neufs, suivre les commandes dans l’ordre. Pour déléguer toute cette partie au script, passer à l’opération 4.',fold('Procédure manuelle · Debian, RAID 1, montage, NFS et Samba',manualStorage())],
 ['Alternative · automatiser toute l’installation','Uniquement si vous avez sauté la procédure manuelle. install-storage.sh transmet les deux disques et l’IP privée d’Ubuntu à scripts/storage.sh.',
 warning('Le formatage détruit les données. Confirmez CREATE-EMPTY-RAID uniquement si les deux volumes sont neufs et identifiés. REUSE-RAID concerne exclusivement le même miroir existant déjà vérifié.')+
 command('cd ~/virtualisation/cloud-lab &&\n'+storageCmd(),'VM 2 · installation',storageValid())+source('install-storage.sh',8,16,'Le script installe mdadm, NFS et Samba, affiche les disques, demande confirmation et appelle scripts/storage.sh.',[10,13,14])],
 ['Contrôler le miroir et son montage','Ces trois commandes lisent l’état du RAID, la source du montage puis l’espace réellement disponible.',vm2('cat /proc/mdstat\nfindmnt /srv/buildapps\ndf -h /srv/buildapps')+check('Deux membres actifs','[UU] indique deux membres actifs. Contrôlez également la fin de la synchronisation et le montage ext4 sur /srv/buildapps.','[2/2] [UU]')+problem('Si un membre manque ou si findmnt ne renvoie rien, ne relancez pas le formatage. Inspectez sudo mdadm --detail /dev/md/buildapps et /etc/fstab.')],
 ['Vérifier ce qui est accessible à Ubuntu','exportfs -v liste les exports actifs. testparm vérifie la configuration Samba. systemctl doit indiquer active pour les deux services.',vm2('sudo exportfs -v\nsudo testparm -s\nsystemctl is-active nfs-server smbd')+
 check('Passage au terminal B','Les exports /srv/buildapps/documents et /srv/buildapps/app-data doivent autoriser '+config.computePrivate+'. Samba doit afficher [documents]. Le RAID ne remplace pas une sauvegarde indépendante.')+problem('Comparez /etc/exports.d/buildapps.exports à l’IP privée de VM 1 et vérifiez la section [documents] de /etc/samba/smb.conf.')]
 ])
}
function renderCompute(){
 const c='install-compute.sh',y='stacks/compose.yaml'
 return sequence([
 ['Valider le chemin réseau vers Debian','Depuis Ubuntu, testez le port NFS de l’adresse privée de VM 2. Le ping vérifie seulement la réponse ICMP. Une connexion TCP réussie ne garantit pas encore les droits sur le partage.',
 command('ping -c 3 '+shellquote(config.storagePrivate),'VM 1 · réseau privé',privateIP(config.storagePrivate))+
 command("timeout 5 bash -c 'true > /dev/tcp/"+(privateIP(config.storagePrivate)?config.storagePrivate:'IP_NAS')+"/2049' && echo 'Port NFS accessible'","VM 1 · TCP 2049",privateIP(config.storagePrivate))+
 problem('Si le test TCP expire, vérifiez l’adresse, le VPC et le pare-feu. Si la connexion est refusée, vérifiez nfs-server sur Debian.')],
 ['Installer Docker et déployer à la main','Les commandes suivent le script du kit, de l’installation du moteur jusqu’aux comptes. Si vous les exécutez, ignorez ensuite la commande automatique.',fold('Procédure manuelle · Docker, .env, YAML et démarrage',manualCompute())],
 ['Identifier les fichiers installés sur Ubuntu','Le dépôt est le dossier source. Le script crée une copie de travail protégée sous /opt/buildapps. Les contrôles et les modifications du système actif se font dans cette copie.',
 table(['Source ou outil','Effet sur VM 1'],[['scripts/compute.sh','Ajoute le dépôt Docker signé, installe nfs-common, Docker Engine et le module Compose, puis active le service.'],['stacks/compose.yaml','Copié dans /opt/buildapps/compose.yaml. Décrit les dix services.'],['install-compute.sh','Crée .env avec LAB_DOMAIN, NAS_IP, les profils drive et desktop et les secrets des bases.'],['desktop/Dockerfile','Construit le conteneur Ubuntu avec XFCE et le serveur de bureau distant.'],['routes.json','Copié dans /opt/buildapps pour préparer le proxy.']])+
 source('scripts/compute.sh',1,21,'apt-get installe les paquets. systemctl enable --now lance Docker et le rend persistant au redémarrage.',[6,18,19,20])+
 source(c,13,47,'Le script protège les fichiers générés et prépare le schéma PostgreSQL de Guacamole. Ne diffusez ni .env ni secrets/.',[15,21,31,39,43])],
 ['Lire la définition de Nextcloud dans Compose','Dans stacks/compose.yaml, les espaces imbriquent les réglages sous le service nextcloud. Les lignes ci-dessous sont celles du projet. Chaque groupe correspond à une liaison de l’application.',
 codeRows(y,39,58,[40,44,47,49,58])+
 explain([['39–42','Image, redémarrage et profil','nextcloud:apache fournit le serveur web. unless-stopped prévoit une reprise automatique. Le profil drive est activé dans .env.'],['43–44','Accès local','127.0.0.1:8081:80 relie le port 8081 de VM 1 au port 80 du conteneur. Le proxy utilise directement nextcloud:80 dans le réseau Docker.'],['45–49','Dépendance PostgreSQL','Compose attend que le contrôle de santé de postgres réussisse. Le nom postgres sert aussi d’adresse réseau à Nextcloud.'],['50–55','Variables d’environnement','Compose remplace les expressions entre accolades avec les valeurs de .env. Le domaine définit les noms acceptés par Nextcloud.'],['56–58','Deux montages distincts','nextcloud-data conserve les données de l’application. documents relie /mnt/shared-documents au NAS via le volume NFS défini plus bas.']])+
 source(y,120,131,'type: nfs choisit le protocole. addr reçoit NAS_IP. device donne le dossier sur Debian. Le second partage sert notamment à tester la persistance.',[123,124,125,131])+
 source('desktop/Dockerfile',1,8,'Le bureau est construit sur Ubuntu dans un conteneur de VM 1. Il ne nécessite pas une troisième VM.')],
 ['Alternative · déployer avec install-compute.sh','Sautez cette opération si vous avez suivi la procédure manuelle. Donnez le domaine sans https:// puis l’IP privée de Debian.',
 command('cd ~/virtualisation/cloud-lab &&\n'+computeCmd(),'VM 1 · installation',computeValid())+
 (!computeValid()?note('<button data-goto="vms">Renseigner le domaine et vérifier les IP privées →</button>'):'')+
 note('Le script valide le YAML, écrit proof.txt dans app-data depuis un conteneur temporaire et le relit depuis un autre. Il lance ensuite docker compose up -d --build. L’option -d laisse les services en arrière-plan et --build construit les images locales.')+
 source(c,48,74,'Après le démarrage, proxy-check.py configure les destinations et service-admin.py initialise les comptes. setup-examples.sh prépare les démonstrations. verify.sh termine les contrôles.',[50,52,53,54,67,68,69,72])],
 ['Raccorder chaque application','Choisir un service pour voir les paramètres, les commandes et le fichier qui réalise la liaison.',links()],
 ['Contrôler manuellement les services','sudo sh -c permet de travailler dans le dossier protégé. && interrompt la suite si la commande précédente échoue. config --quiet valide le YAML sans imprimer les secrets. ps affiche les états.',
 cmd('sudo systemctl is-active docker\nsudo docker compose version')+compose('config --quiet && docker compose ps -a')+
 check('État attendu','Docker doit être actif. Vérifiez que les services restent en fonctionnement et que les bases passent à healthy. Un conteneur en boucle de redémarrage doit être examiné avant la publication.')+
 fold('Diagnostic de Nextcloud et PostgreSQL',note('Les 30 dernières lignes permettent de distinguer un échec de connexion à la base d’un problème de montage. Gardez les journaux privés.')+compose('logs --tail 30 nextcloud postgres'))],
 ['Vérifier l’écriture sur le NAS','Le contrôle vérifie la syntaxe Nginx, relit le fichier de preuve et teste le droit d’écriture avec le compte www-data dans le conteneur Nextcloud.',
 cmd('sudo bash /opt/buildapps/verify.sh')+source('verify.sh',1,10,'La dernière ligne s’affiche uniquement si les contrôles précédents ont réussi.',[6,7,8,9])+
 check('Déploiement interne prêt','La sortie doit contenir persistence-test, puis Compute checks passed. Les accès publics seront configurés à l’étape suivante.')+
 problem('Si le montage échoue, comparez NAS_IP à l’IP privée de Debian et vérifiez les exports. Si seuls le bureau, les moniteurs ou NAS Documents manquent, contrôlez les comptes avant de relancer les exemples.')+
 fold('Reconfigurer uniquement les exemples',cmd('sudo bash /opt/buildapps/setup-examples.sh')+source('scripts/examples.py',15,30,'Le script crée la connexion RDP et déclare le stockage externe local dans Nextcloud.',[19,25,28]))]
 ])
}
function renderDNS(){
 const ready=validDomain(config.domain)&&config.domain!==defaults.domain&&validIP(config.computePublic)&&!config.computePublic.startsWith("203.0.113.")
 return sequence([
 ['Associer les six noms à VM 1','Créez ces enregistrements A dans la zone DNS du domaine. Le mode DNS uniquement correspond au kit Certbot. Si votre laboratoire fonctionne déjà derrière Cloudflare Origin CA, conservez sa configuration.',
 table(['Nom complet','Type','Adresse IPv4','Mode'],samples.map(([p])=>[esc(p+'.'+config.domain),'A',pv('computePublic'),'DNS uniquement']))+
 (!ready?note('Valeurs d’exemple ou incomplètes. <button data-goto="vms">Vérifier les paramètres</button>'):'')],
 ['Comparer les réponses DNS','getent interroge le résolveur de la machine. ahostsv4 demande les adresses IPv4 et head -1 limite chaque résultat à la première ligne.',command(samples.map(([p])=>'getent ahostsv4 '+shellquote(p+'.'+config.domain)+' | head -1').join('\n'),'VM 1 · DNS',ready)+check('Six réponses attendues','Chaque nom doit renvoyer '+config.computePublic+'. Vérifiez aussi les enregistrements AAAA obsolètes, qui peuvent détourner le trafic IPv6.')],
 ['Vérifier les destinations internes','Le DNS conduit au serveur. Nginx Proxy Manager distingue les requêtes par leur nom et transmet chacune au service Docker correspondant. Le dernier champ de routes.json définit le chemin utilisé pour le contrôle.',
 codeRows('routes.json',1,8,[5])+note('Pour drive, le proxy contacte nextcloud sur le port 80 du réseau Docker. /status.php sert à vérifier la réponse du service. Aucune ouverture publique du port 8081 n’est nécessaire.')+
 source('scripts/proxy-check.py',60,75,'Le script utilise l’interface locale du proxy pour configurer les destinations lors de l’installation Ubuntu.')],
 ['Configurer le reverse proxy','La configuration se déroule en deux temps. Compose démarre Nginx Proxy Manager, puis son API enregistre les six destinations.',proxyDetails()],
 ['Publier avec Let’s Encrypt','Pour la variante DNS uniquement, vérifiez que les ports 80 et 443 sont accessibles sur VM 1. Certbot réserve temporairement le port 80 pour prouver le contrôle des six noms. Le script accepte les conditions de Let’s Encrypt et peut interrompre brièvement le proxy.',
 command(httpsCmd(),'VM 1 · publication',ready&&validEmail(config.email)&&config.email!==defaults.email)+source('publish-https.sh',5,20,'Le script vérifie les comptes, obtient le certificat puis transmet les fichiers à tls.py. Prévoyez le renouvellement avant expiration.',[7,15,18,20])+note('scripts/tls.py associe le certificat aux six hôtes et active les ports publics via compose.override.yaml. La clé privée reste sur le serveur.')],
 ['Tester HTTPS depuis le poste local','curl contrôle le certificat et affiche les en-têtes de réponse. Ne désactivez pas la vérification TLS.',command('curl -I '+shellquote('https://drive.'+config.domain),'Poste local',ready)+check('Réponse attendue','Une réponse HTTP 200 ou une redirection vers la connexion confirme que le serveur a répondu en HTTPS.')+problem('Nom introuvable, vérifiez le DNS. Certificat incorrect, contrôlez les noms couverts. Erreur 502, vérifiez la destination du proxy et le conteneur concerné.')]
 ])
}

function modifications(){
 return panel('Distinguer la source de la configuration active',table(['Modification','Dans le dépôt','Sur la VM'],[
 ['Services et volumes','stacks/compose.yaml','/opt/buildapps/compose.yaml'],
 ['Routage','routes.json','/opt/buildapps/routes.json et interface Nginx Proxy Manager'],
 ['Page de test','website.html','/opt/buildapps/website.html'],
 ['Partages Debian','scripts/storage.sh','/etc/exports.d/buildapps.exports et /etc/samba/smb.conf']])+
 note('Modifier le dépôt ne met pas à jour la VM. Une nouvelle exécution de l’installation peut remplacer les fichiers copiés. Conservez vos adaptations dans votre copie du projet.'))+
 panel('Exemple pratique · modifier le service website',note('Dans le YAML, le chemin à gauche pointe sur Ubuntu. Le chemin à droite est celui que Nginx lit dans le conteneur. Le suffixe ro réserve la modification à l’hôte.')+codeRows('stacks/compose.yaml',20,24,[24])+
 note('Sur le laboratoire de test, sauvegardez le fichier avant édition. Si la sauvegarde existe déjà, conservez-la et choisissez un autre nom. Avec nano, modifiez le titre HTML, puis enregistrez avec Ctrl + O, Entrée et Ctrl + X.')+
 cmd('sudo cp -i /opt/buildapps/website.html /opt/buildapps/website.html.avant\nsudo nano /opt/buildapps/website.html')+
 note('Rechargez lab.'+pv('domain')+'. Si le remplacement du fichier a changé son identifiant sur disque, recréez uniquement website pour rétablir le montage. Cette opération interrompt brièvement le site de test.')+
 fold('Recréer le service ou restaurer la sauvegarde',compose('config --quiet && docker compose up -d --no-deps --force-recreate website')+note('Pour annuler la modification, vérifiez la sauvegarde avant de restaurer, puis rechargez le site et recréez website si nécessaire.')+cmd('sudo cp -i /opt/buildapps/website.html.avant /opt/buildapps/website.html'))) +renderChange()
}
const renderers={intro:renderIntro,vms:renderNetwork,github:renderGithub,storage:renderStorage,compute:renderCompute,dns:renderDNS,
 access:()=>renderAccess()+note('Le compte labshare de Debian est indépendant des cinq comptes web. Depuis un poste Windows relié au réseau privé ou au VPN, utilisez <code>\\\\'+pv('storagePrivate')+'\\documents</code>. Ne publiez pas SMB sur Internet.'),
 demo:renderDemo,change:modifications,cleanup:renderCleanup}
function chapter(s){
 return '<div id="work">'+renderers[s.id]()+'</div>'
}
function updateControls(){
 const current=steps[active]
 if(!current)return
 const blocks=[...document.querySelectorAll('#work .card-action')]
 const items=blocks.length>=3 && !['change','cleanup'].includes(current.id)?blocks:[...document.querySelectorAll('#work .panel:not(.file-panel),#work .architecture')].filter(x=>!x.closest('details'))
 if(items.length>1){
  const jump=document.createElement('div')
  jump.className='jump'
  jump.innerHTML='<label for="section-select">Dans cette étape</label><select id="section-select" aria-label="Accéder à une opération"><option value="">Aller directement à…</option></select>'
  $('#work').before(jump)
  const select=$('#section-select')
  items.forEach((item,i)=>{
   const h=item.querySelector('h2,h3')
   select.add(new Option((i+1)+'  ·  '+(h?h.textContent:'Architecture du déploiement'),String(i)))
   item.tabIndex=-1
  })
  select.onchange=()=>{if(select.value==='')return;const item=items[Number(select.value)];if(item.querySelector(':scope > details:only-of-type')?.querySelector('.op'))item.querySelector(':scope > details').open=true;item.scrollIntoView({block:'start'});item.focus({preventScroll:true});select.value=''}
 }
 $('#next').textContent=steps[active+1]?steps[active+1].nav+' →':'Retour au début →'
 const nav=$('.navstep.active')
 if(nav)$('#sidebar').scrollTop=Math.max(0,nav.offsetTop-$('#sidebar').clientHeight/2)
}
$('#focus').onclick=()=>{
 const compact=document.body.classList.toggle('focus')
 $('#focus').textContent=compact?'Afficher le plan':'Masquer le plan'
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){$('#sidebar').classList.remove('open');$('#menu').setAttribute('aria-expanded','false')}
 if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||e.target.closest('input,select,textarea,[contenteditable]')||$('#file-dialog').open||window.getSelection().toString())return
 if(e.key==='ArrowRight'&&active<steps.length-1)$('#next').click()
 if(e.key==='ArrowLeft'&&active>0)$('#prev').click()
})
document.addEventListener('input',e=>{
 if(!e.target.dataset.param)return
 document.querySelectorAll('#work .copy').forEach(b=>{b.disabled=true;b.textContent='Actualiser les paramètres'})
})

// Les commandes manuelles proviennent des mêmes fichiers que les installateurs.
function lines(file,a,b){return SRC[file].split('\n').slice(a-1,b).join('\n')}
function manual(title,why,body){return '<div class="op"><h3>'+title+'</h3>'+note(why)+body+'</div>'}
function fragment(file,a,b,title,why,more=false){
 const text=lines(file,a,b)
 const body=command(text,'Bash · '+file+' · '+a+'–'+b)
 return manual(title,why,more?fold('Voir les commandes · '+file+' '+a+'–'+b,body):body)
}
function manualStorage(){
 const f='scripts/storage.sh'
 const ip=privateIP(config.computePrivate)?config.computePrivate:'IP_PRIVEE_UBUNTU'
 return warning('Installation manuelle sur Debian neuve. Choisissez ce parcours ou le script automatique. Sur un NAS déjà installé, passez aux contrôles. Conservez le même terminal et arrêtez-vous à la première erreur.')+
 manual('Actualiser Debian','Passez dans un shell administrateur. update recharge la liste des paquets. upgrade applique les mises à jour disponibles après validation.',vm2('sudo bash --noprofile --norc')+cmd('set -euo pipefail\napt-get update\napt-get upgrade','Debian · administrateur'))+
 manual('Installer les outils du NAS','mdadm gère le RAID logiciel. nfs-kernel-server partage les dossiers avec Ubuntu. Samba permet un accès depuis Windows. Python et OpenSSL servent aux contrôles et aux secrets.',cmd('apt-get install -y python3 mdadm nfs-kernel-server samba openssl','Debian · administrateur'))+
 manual('Définir les deux disques et le client NFS','Les valeurs viennent du formulaire précédent. Vérifiez que les deux liens correspondent aux volumes neufs de même taille attachés dans Akamai.',command('a='+shellquote(config.volumeA)+'\nb='+shellquote(config.volumeB)+'\nip='+shellquote(ip)+'\nraid=/dev/md/buildapps\nlsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS "$a" "$b"','Debian · même terminal',storageValid()))+
 manual('Vérifier les volumes sans les modifier','Ces contrôles du kit refusent les alias, les partitions, les signatures et les volumes occupés. La dernière ligne affiche les deux disques retenus.',fold('Commandes de vérification à exécuter avant création',command('test ! -e "$raid"\n'+lines(f,7,8)+'\n'+lines(f,20,28)+'\n'+lines(f,35,35),'Debian · validation',storageValid())))+
 manual('Créer le miroir RAID 1','--level=1 écrit les mêmes données sur les deux membres. --raid-devices=2 fixe leur nombre. Le volume logique créé est /dev/md/buildapps.',warning('Création destructive sur deux volumes neufs uniquement. Ne recopiez jamais ces lignes sur un RAID existant. Les commandes de création et de formatage sont affichées sans bouton de copie.')+codeRows(f,38,39,[38])+cmd('cat /proc/mdstat\nmdadm --detail "$raid"','Debian · contrôle du miroir'))+
 manual('Créer le système de fichiers ext4','Formatez une seule fois le nouveau miroir, jamais les disques séparément. Le label buildapps-raid permet au script de le reconnaître.',codeRows(f,40,40,[40]))+
 fragment(f,42,58,'Monter le RAID dans /srv/buildapps','Le script lit l’UUID du système de fichiers pour /etc/fstab et celui du miroir pour /etc/mdadm/mdadm.conf. update-initramfs conserve cette configuration au démarrage. Le montage se fait avec mount /srv/buildapps.',true)+
 fragment(f,59,65,'Créer les répertoires et appliquer les droits','Nextcloud écrit avec l’identifiant 33. Le test de persistance utilise 1000. Le dossier backups reste privé.')+
 manual('Déclarer les partages NFS','Chaque ligne de /etc/exports.d/buildapps.exports associe un dossier à l’IP privée autorisée. rw permet l’écriture et root_squash limite les droits du compte root distant.',cmd(lines(f,66,67)+'\nexportfs -ra\nexportfs -v','Debian · recharger puis lire les exports'))+
 manual('Associer le compte Samba au dossier documents','Créez labshare et définissez son mot de passe en privé. Dans cette procédure manuelle, conservez-le vous-même. Seul le mode automatisé écrit le mot de passe dans /root/.buildapps-smb-password.',cmd(lines(f,69,69)+'\nsmbpasswd -a labshare','Debian · administrateur')+fold('Ajouter la section [documents] à /etc/samba/smb.conf',cmd(lines(f,77,92),'Debian · configuration Samba')))+
 manual('Démarrer NFS et Samba','Les deux services attendent le montage de /srv/buildapps. testparm valide Samba, exportfs recharge NFS et systemctl active les services. exit quitte le shell administrateur.',fold('Configurer la dépendance au montage et démarrer',cmd(lines(f,93,103)+'\nexit','Debian · fin de la procédure manuelle')))
}
function manualCompute(){
 const f='scripts/compute.sh',c='install-compute.sh'
 return warning('Sur Ubuntu neuve, choisissez la procédure manuelle ou la commande automatique. Exécutez les blocs dans le même shell, y compris les blocs repliés. En cas d’erreur, arrêtez la procédure.')+
 manual('Préparer le terminal Ubuntu','Depuis cloud-lab, ouvrez Bash en administrateur. SRC mémorise le répertoire source avant le passage à /opt/buildapps.',cmd('cd ~/virtualisation/cloud-lab && sudo bash --noprofile --norc')+
 command('set -euo pipefail\nSRC=$(pwd)\ntest -f "$SRC/install-compute.sh"\nDOMAIN='+shellquote(config.domain)+'\nNAS='+shellquote(config.storagePrivate)+'\n'+lines(c,6,10),'Ubuntu · domaine et NAS',computeValid()))+
 fragment(f,4,7,'Installer le client NFS et les prérequis','nfs-common permet à Ubuntu de monter les exports Debian. curl et les certificats servent au téléchargement de la clé Docker.')+
 fragment(f,8,18,'Ajouter le dépôt officiel de Docker','La clé est enregistrée dans /etc/apt/keyrings/docker.asc. Le fichier docker.sources indique à APT où récupérer les paquets et quelle clé utiliser.',true)+
 fragment(f,19,22,'Installer Docker et Compose','Le moteur exécute les conteneurs. Le module Compose lit le YAML. enable --now démarre le moteur et le réactive au prochain démarrage.')+
 fragment(c,14,29,'Créer /opt/buildapps et le fichier .env','Les variables DOMAIN et NAS deviennent LAB_DOMAIN et NAS_IP. OpenSSL génère les secrets et COMPOSE_PROFILES active Nextcloud et le bureau. Ne projetez pas le contenu de .env.',true)+
 fragment(c,31,33,'Mettre le YAML et les fichiers associés en place','Le point final désigne le dossier courant, /opt/buildapps. Compose y trouve compose.yaml, à côté de routes.json et du répertoire desktop.')+
 fragment(c,34,48,'Initialiser les accès et la base Guacamole','Les secrets restent sur la VM. initdb.sh fournit les tables SQL au premier démarrage de guac-db. Le dernier bloc charge les variables du fichier .env.',true)+
 fragment(c,50,53,'Contrôler le YAML et tester NFS','config --quiet vérifie le plan. Un premier conteneur écrit proof.txt sur le NAS. Le second doit relire persistence-test.',true)+
 fragment(c,54,54,'Démarrer les dix services','up crée les conteneurs, -d les laisse tourner en arrière-plan et --build construit le bureau depuis desktop/Dockerfile.')+
 fragment(c,55,66,'Attendre les interfaces locales','Le démarrage du conteneur peut précéder la disponibilité de son application. Cette boucle attend Nextcloud, Guacamole, le proxy et Kuma.',true)+
 fragment(c,67,68,'Créer les routes puis initialiser les comptes','Le premier script configure le proxy depuis routes.json. Le second initialise et teste les cinq comptes avec les secrets générés.')+
 manual('Raccorder les applications','setup-examples.sh crée la session RDP, le dossier NAS Documents et les contrôles Kuma. verify.sh teste les liaisons. Quittez ensuite le shell administrateur.',cmd('bash setup-examples.sh\nbash verify.sh\nexit','Ubuntu · fin de la procédure manuelle'))
}

function links(){
 const y='stacks/compose.yaml'
 return note('Compose crée les conteneurs et leur réseau. Les réglages propres à chaque application se font ensuite via ses commandes ou son interface. Ouvrez le service à examiner.')+
 fold('Guacamole · relier le navigateur au bureau XFCE',
 flow([['Guacamole','Interface web'],['guacd','Passerelle','blue'],['desktop:3389','RDP','green']])+
 note('Le Dockerfile du bureau installe XFCE et xrdp. Dans Compose, GUACD_HOSTNAME désigne guacd et POSTGRESQL_HOSTNAME désigne guac-db. La base conserve les connexions.')+
 codeRows(y,94,100,[95,96])+
 note('Après le démarrage, scripts/examples.py crée la connexion Ubuntu XFCE desktop par l’API Guacamole. Voici les réglages à saisir pour la reproduire manuellement dans Paramètres → Connexions → Nouvelle connexion.')+
 table(['Champ','Valeur'],[['Protocole','RDP'],['Hôte','desktop, nom du service Docker'],['Port','3389'],['Compte du bureau','student'],['Mot de passe','Valeur de /opt/buildapps/secrets/desktop-password, à consulter hors projection.']])+
 note('Le compte guacadmin donne accès au portail. Le compte student ouvre la session Linux. Dans Guacamole, ouvrez la connexion puis vérifiez que XFCE apparaît.')+
 source('scripts/examples.py',15,22,'Le script cherche le nom de la connexion avant de la créer.',[19,20])+source('desktop/Dockerfile',1,8,'Le service de bureau écoute en RDP sur le réseau Docker.',[3,7])+
 fold('Si la cible utilise VNC',note('Il faut un serveur VNC actif et joignable depuis guacd. Créez une autre connexion, choisissez VNC, renseignez le nom réseau de cette cible, son port réel (souvent 5900) et le mot de passe VNC. Le bureau fourni ici utilise xrdp. Changer uniquement le protocole dans Guacamole ne suffit pas. Gardez ces ports sur le réseau privé.')+'<a href="https://guacamole.apache.org/doc/1.6.0/gug/configuring-guacamole.html#vnc" target="_blank" rel="noopener">Documentation Apache Guacamole ↗</a>'))+
 fold('Nextcloud · faire apparaître le partage NFS',
 note('Le volume documents apparaît dans le conteneur sous /mnt/shared-documents. Il reste à déclarer ce chemin dans Nextcloud. Le programme occ s’exécute avec le compte web www-data.')+
 compose('exec -u www-data nextcloud php occ files_external:list')+
 note('Si NAS Documents existe déjà, ouvrez-le dans drive. Pour un premier raccordement manuel, activez le module puis créez le stockage local. Le chemin est local pour le conteneur, même si les données résident sur Debian.')+
 compose('exec -u www-data nextcloud php occ app:enable files_external')+
 compose('exec -u www-data nextcloud php occ files_external:create "/NAS Documents" local null::null -c datadir=/mnt/shared-documents')+
 source('scripts/examples.py',23,30,'Le script automatise ces opérations puis écrit lab-proof.txt.',[25,28,29]))+
 fold('Portainer · administrer le moteur Docker local',note('Le montage docker.sock donne à Portainer le contrôle du moteur d’Ubuntu. scripts/service-admin.py crée le compte et vérifie les environnements. Dans Portainer, ouvrez l’environnement Docker local puis Containers. Vous devez retrouver les services de docker compose ps. Ce socket doit rester privé.')+codeRows(y,11,19,[18]))+
 fold('Uptime Kuma · créer les sept contrôles',note('Dans monitor, utilisez Ajouter une sonde. Choisissez HTTP pour les cinq premières cibles et TCP pour les deux dernières. Les noms de services se résolvent sur le réseau Docker de Kuma.')+
 table(['Type','Cible'],[['HTTP','http://website/'],['HTTP','http://proxy:81/'],['HTTP','http://portainer:9000/api/status'],['HTTP','http://nextcloud/status.php'],['HTTP','http://guacamole:8080/'],['TCP','desktop · 3389'],['TCP',pv('storagePrivate')+' · 2049']])+source('scripts/examples.py',37,46,'Le script ajoute les contrôles absents via Socket.IO.',[38,43,44]))+
 fold('Site nginx · servir le fichier HTML',note('Le service website monte website.html en lecture seule à la place de index.html. Le proxy utilisera website:80 pour le nom lab. L’étape 9 détaille la modification du fichier.')+codeRows(y,20,24,[24]))+
 fold('Nginx Proxy Manager · créer les routes',note('Le YAML démarre le proxy. scripts/proxy-check.py lit routes.json et enregistre les hôtes par API. L’étape suivante montre la configuration manuelle et la publication HTTPS.')+'<button class="secondary" data-goto="dns">Voir les six routes →</button>')
}
function proxyDetails(){
 return manual('Démarrer le proxy avec Compose','Le service proxy rend son interface d’administration accessible depuis Ubuntu sur 127.0.0.1:8181. Les volumes conservent la configuration et les certificats.',codeRows('stacks/compose.yaml',3,10,[7,9,10]))+
 manual('Créer les hôtes après le démarrage','La ligne 67 de install-compute.sh appelle scripts/proxy-check.py. Ce script combine le préfixe de routes.json et LAB_DOMAIN, puis crée les hôtes absents via l’API locale. Il refuse de remplacer une destination existante différente.',
 source('scripts/proxy-check.py',6,12,'Le script lit /opt/buildapps/routes.json et utilise l’API locale.',[7,12])+source('scripts/proxy-check.py',60,75,'GET liste les hôtes. POST ajoute chaque route absente.',[60,69,73]))+
 manual('Reproduire une route manuellement','Si la route existe, ouvrez-la pour la contrôler. Avant la publication publique, ouvrez un tunnel SSH depuis votre poste puis accédez à http://127.0.0.1:8181 dans le navigateur.',
 command('ssh -N -L 8181:127.0.0.1:8181 '+config.user+'@'+config.computePublic,'Poste local · garder le terminal ouvert',sshValid('computePublic'))+
 note('Dans Nginx Proxy Manager, ouvrez Hosts → Proxy Hosts → Add Proxy Host. Pour drive, saisissez les valeurs suivantes puis enregistrez. Répétez avec les autres lignes de routes.json si nécessaire.')+
 table(['Champ','Valeur'],[['Domain Names','drive.'+pv('domain')],['Scheme','http'],['Forward Hostname / IP','nextcloud'],['Forward Port','80'],['Websockets Support','Activé']])+
 note('Enregistrez la route puis contrôlez la syntaxe Nginx. Modifier routes.json seul ne change pas les hôtes déjà enregistrés.')+compose('exec -T proxy nginx -t'))
}

render()
