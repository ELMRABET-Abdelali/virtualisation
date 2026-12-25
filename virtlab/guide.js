"use strict"
const $=q=>document.querySelector(q)
const files=window.VIRTLAB_SOURCES
const yaml='stacks/compose.yaml', storage='scripts/storage.sh', install='install-compute.sh'
const pages=[]
function lesson(id,label,title,lead,path,steps,check,lab,source,auto){
 pages.push({id,label,title,lead,path,steps,check,lab,source,auto})
}
lesson('intro','Le trajet du fichier','Où va mon fichier ?',
'Vous déposez bonjour.txt dans le dossier « NAS Documents » de Nextcloud. Suivons ce petit fichier jusqu’aux deux disques qui le conservent.',
['pc|Votre ordinateur|Envoie bonjour.txt','app|VM 1 · Applications|Reçoit le fichier','disk|VM 2 · Stockage|Écrit sur deux disques'],
[['Vous choisissez le fichier','Le navigateur envoie une copie à Nextcloud, une application qui permet de ranger et de retrouver des documents en ligne.'],
['La première machine reçoit la demande','Elle vérifie votre compte. Dans « NAS Documents », elle utilise un dossier partagé avec la deuxième machine.'],
['La deuxième machine écrit les données','Ses deux disques gardent le même contenu. Demain, un autre ordinateur pourra lire ce fichier avec votre compte.']],
'Fermez le navigateur. Le document reste sur la deuxième machine. Pour le retrouver, ouvrez à nouveau le même dossier.','demo',null,
'Ce guide se lit sans serveur. Pour refaire l’installation sur des machines neuves, commencez par les paramètres de l’atelier. Les flèches ← et → changent de page.')
lesson('vms','Deux machines','Pourquoi deux ordinateurs ?',
'Une machine virtuelle (VM) est un ordinateur créé par logiciel. Elle a son propre système, sa mémoire et son adresse. Ici, une machine fait tourner les applications et l’autre garde les documents.',
['app|VM 1 · Ubuntu|8 Go de mémoire','net|Réseau privé|Relie les deux VM','disk|VM 2 · Debian|4 Go de mémoire'],
[['Créer le réseau dans Akamai','Dans Cloud Manager, choisissez une région qui propose VPC et Block Storage. Créez un VPC, le réseau privé, puis un sous-réseau comme 10.20.0.0/24.'],
['Créer les deux VM dans ce réseau','Choisissez Ubuntu 24.04 pour VM 1 et Debian 12 pour VM 2. Ajoutez votre clé SSH. Notez pour chacune l’adresse publique et l’adresse privée. Les exemples du guide sont fictifs.'],
['Ajouter deux disques à VM 2','Dans Volumes, créez deux volumes vides de 50 Go dans la même région et attachez-les à Debian. Gardez son disque système à part. Ces ressources peuvent être facturées.']],
'La console doit montrer deux VM dans le même sous-réseau et deux volumes supplémentaires sur Debian.','vms',null,'Cette préparation se fait dans Akamai. Les scripts commencent après la création des machines.')
lesson('reseau','Adresses et accès','Comment entrer dans une VM ?',
'Une adresse IP indique quelle machine joindre. Le port indique quel service appeler. SSH ouvre un terminal distant pour écrire des commandes sur cette machine.',
['pc|Votre terminal|Commande SSH','net|Port 22|Accès autorisé','disk|VM 2 · Debian|Exécute la commande'],
[['Régler le pare-feu','Autorisez SSH sur le port TCP 22 depuis votre IP publique uniquement. Pour le partage de fichiers, VM 2 accepte TCP 2049 depuis l’IP privée de VM 1 uniquement. Gardez les ports internes hors d’Internet.'],
['Ouvrir le terminal de votre ordinateur','Remplacez le compte et l’adresse par ceux de VM 2. Vérifiez l’empreinte de la clé du serveur dans la console avant de l’accepter. SSH utilise la clé privée restée sur votre ordinateur.','ssh root@203.0.113.20','Ordinateur · exemple',false],
['Vérifier où vous êtes','hostname donne le nom de la machine. ip affiche ses adresses, -br résume la sortie et -4 limite la liste à IPv4. Ouvrez un second terminal pour Ubuntu. La commande exit ferme la session.','hostname\nip -br -4 addr','Dans chaque VM']],
'Repérez les deux IP privées. Exemple pour Ubuntu, 10.20.0.10. Pour Debian, 10.20.0.20. Une adresse privée sert aux échanges entre les VM.','vms',null,'L’atelier prépare les commandes SSH à partir de vos paramètres. Il ne se connecte à aucune machine.')
lesson('github','Le dossier du projet','Où sont les instructions ?',
'GitHub héberge le projet. Git en fait une copie sur chaque machine. Un fichier .sh contient des commandes que le programme Bash peut lire dans l’ordre.',
['net|GitHub|Projet public','pc|git clone|Copie le projet','folder|cloud-lab|Scripts et fichiers'],
[['Installer Git sur les deux VM neuves','sudo donne les droits d’administration. apt-get update actualise la liste des logiciels disponibles. install télécharge et installe Git. Si Debian est connecté en root sans sudo, retirez sudo de ces lignes et installez aussi le paquet sudo.','sudo apt-get update\nsudo apt-get install git','VM 2 puis VM 1'],
['Copier le dépôt une seule fois','Depuis votre dossier personnel, git clone crée le dossier virtualisation. Si la copie existe déjà, passez à la suite.','cd ~\ngit clone https://github.com/ELMRABET-Abdelali/virtualisation.git','Chaque VM neuve'],
['Entrer dans le dossier du kit','cd change de dossier. Le signe ~ désigne votre dossier personnel. pwd indique le chemin actuel et ls montre les fichiers.','cd ~/virtualisation/cloud-lab\npwd\nls','Chaque VM']],
'Vous devez voir install-storage.sh et install-compute.sh. Les deux VM ont le même kit. Chacune utilisera son propre script.','github',['install-storage.sh',1,6],'Le bloc de préparation regroupe ces commandes. Pour la suite, commencez par le stockage. Ubuntu aura besoin du dossier partagé au démarrage.')
lesson('storage','Le miroir RAID 1','Pourquoi 100 Go donnent-ils 50 Go ?',
'Le RAID 1 recopie les mêmes données sur deux disques. Pour un fichier de 1 Mo, chaque disque garde 1 Mo. Une suppression est aussi reproduite sur les deux.',
['folder|bonjour.txt|1 Mo à écrire','app|RAID 1|Écriture en miroir','disk|Disques A et B|1 Mo sur chacun'],
[['Identifier les disques avant toute écriture','lsblk liste les disques, leur taille, leur format et leur point de montage. ls -l relie les noms stables aux disques. Écartez le disque qui porte / et tout volume déjà utilisé. Un doute suffit pour s’arrêter.','lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS\nls -l /dev/disk/by-id/','VM 2 · lecture seule'],
['Lire les opérations du script','mdadm associe les deux volumes en miroir. mkfs.ext4 crée le système de fichiers et efface les anciennes données. mount rend le résultat accessible dans /srv/buildapps. Le fichier /etc/fstab conserve le montage après redémarrage. Ne formatez jamais un laboratoire existant.'],
['Contrôler le miroir déjà créé','cat lit l’état du RAID. findmnt indique le disque qui fournit le dossier. Attendez la fin de la synchronisation avant de conclure.','cat /proc/mdstat\nfindmnt /srv/buildapps','VM 2 · après installation']],
'La mention [UU] indique que les deux membres sont actifs. Si vous voyez un tiret bas à la place d’un U, le miroir est dégradé. Gardez une sauvegarde indépendante.','storage',[storage,'mdadm --create',3],
'Sur VM 2 neuve uniquement, install-storage.sh reçoit les deux chemins de disques puis l’IP privée de VM 1. Il vérifie les volumes avant de demander confirmation. Il prépare aussi le partage de la page suivante.')
lesson('nfs','Le dossier partagé','Comment lire le même dossier à distance ?',
'Un NAS est un stockage accessible par le réseau. NFS est la méthode utilisée ici pour ouvrir un dossier Debian depuis Ubuntu. Le nom du dossier peut changer selon l’endroit où on le regarde.',
['disk|Debian|/srv/buildapps/documents','net|NFS|Réseau privé','folder|Nextcloud|/mnt/shared-documents'],
[['Voir ce que Debian partage','Le fichier buildapps.exports indique le dossier et le client autorisé. exportfs -v affiche les partages actifs. rw autorise la lecture et l’écriture sous réserve des droits du dossier.','sudo cat /etc/exports.d/buildapps.exports\nsudo exportfs -v','VM 2'],
['Essayer un montage temporaire en lecture seule','Sur Ubuntu avec nfs-common installé, créez un dossier vide. Remplacez l’IP par celle de Debian. mount -t nfs relie ce dossier au NAS. ro interdit les écritures pendant cet essai.','sudo mkdir /mnt/essai-nas\nsudo mount -t nfs -o ro,vers=4 10.20.0.20:/srv/buildapps/documents /mnt/essai-nas','VM 1 · exemple à adapter',false],
['Contrôler puis détacher le dossier de test','findmnt doit montrer le chemin distant. umount coupe uniquement cette liaison temporaire. Docker utilisera son propre montage.','findmnt /mnt/essai-nas\nsudo umount /mnt/essai-nas','VM 1 · après le test']],
'Si la connexion expire, vérifiez les IP privées et le port 2049. Si l’accès est refusé, vérifiez l’adresse autorisée et les droits du dossier.','storage',[yaml,'  documents:',6],
'Le script de stockage installe nfs-kernel-server et Samba. Samba donne accès au même dossier depuis Windows avec le compte labshare sur un réseau privé. Compose lit NAS_IP et monte automatiquement le partage NFS.')
lesson('compute','Docker','Comment lancer une application ?',
'Une image contient une application prête à démarrer. Docker s’en sert pour créer un conteneur, un espace isolé où cette application fonctionne. Plusieurs conteneurs peuvent partager Ubuntu.',
['folder|Image nginx:alpine|Modèle téléchargé','app|Docker|Crée le conteneur','pc|Site web|Répond sur VM 1'],
[['Reconnaître les outils installés','Dans scripts/compute.sh, apt ajoute les logiciels depuis le dépôt Docker. systemctl enable --now docker démarre Docker et prévoit son lancement au prochain démarrage. Ces commandes de contrôle affichent son état et la version de Compose.','sudo systemctl is-active docker\nsudo docker compose version','VM 1 · déjà installée'],
['Démarrer un site temporaire à la main','run crée un conteneur. -d le laisse tourner en arrière-plan. --rm le supprimera à l’arrêt. Le port 8099 de la VM mène au port 80 du site. 127.0.0.1 limite l’accès à la VM. Choisissez un port et un nom libres.','sudo docker run -d --rm --name essai-virtlab -p 127.0.0.1:8099:80 nginx:alpine','VM 1 · essai indépendant'],
['Interroger le site puis arrêter cet essai','curl -I demande les en-têtes de la page. Cherchez 200 OK avant d’arrêter uniquement le conteneur de test que vous venez de créer.','curl -I http://127.0.0.1:8099','VM 1'],
['Fermer le site temporaire','stop arrête le conteneur nommé essai-virtlab. Les applications du laboratoire continuent de fonctionner.','sudo docker stop essai-virtlab','VM 1 · si créé ci-dessus']],
'Vous avez lancé un seul site. Pour démarrer plusieurs applications ensemble, on écrit leurs réglages dans un fichier commun.','compute',['scripts/compute.sh','apt-get install -y docker-ce',3],
'Sur une VM Ubuntu neuve, depuis cloud-lab, sudo bash install-compute.sh example.com 10.20.0.20 installe Docker et prépare toutes les applications. Remplacez le domaine et l’IP privée de Debian. Le NAS doit déjà être prêt.')
lesson('yaml','Lire le YAML','Comment Docker lit-il ce fichier ?',
'Compose lit un plan écrit en YAML. Les extensions .yml et .yaml désignent le même format. Sélectionnez une ligne pour découvrir ce qu’elle demande à Docker.',
['folder|compose.yaml|Décrit les services','app|Docker Compose|Lit le plan','pc|website|Affiche website.html'],
[['Trouver le bon fichier','Dans GitHub, ouvrez cloud-lab/stacks/compose.yaml. Lors de l’installation, le script le copie dans /opt/buildapps/compose.yaml. C’est cette copie que la VM utilise.','sudo less /opt/buildapps/compose.yaml','VM 1 · q pour quitter'],
['Lire les décalages','Les espaces à gauche indiquent à quel bloc appartient une ligne. image et volumes sont au même niveau sous website. Un tiret commence un élément de liste. Gardez les espaces, sans tabulation.'],
['Vérifier la syntaxe sans démarrer de service','Depuis le dossier installé, config --quiet vérifie le plan et les variables sans afficher les valeurs. config --services donne les noms des services.','sudo sh -c "cd /opt/buildapps && docker compose config --quiet && docker compose config --services"','VM 1']],
'Si website apparaît avec les autres services, Compose sait lire le plan. Cela ne prouve pas encore que le site répond.','change',[yaml,'  website:',5],
'Le fichier .env fournit les valeurs propres au laboratoire, dont NAS_IP et les mots de passe. Gardez-le privé. Le script vérifie la configuration puis lance docker compose up -d --build.')
lesson('services','Les applications','Qui fait quoi sur Ubuntu ?',
'Quand vous ouvrez Nextcloud, plusieurs programmes travaillent ensemble. L’un affiche les dossiers, un autre gère les informations des comptes, et le NAS garde les fichiers du dossier partagé.',
['pc|Nextcloud|Affiche les documents','app|PostgreSQL|Gère les métadonnées','disk|NAS Documents|Contenu partagé'],
[['Lire la dépendance','Dans Compose, POSTGRES_HOST vaut postgres. Le nom du service sert d’adresse à Nextcloud dans le réseau Docker. depends_on et service_healthy font attendre le démarrage de la base.'],
['Voir les programmes actifs','Le dossier /opt/buildapps est réservé à l’administration. sudo sh -c exécute les commandes entre guillemets avec ces droits. && passe à la suite seulement en cas de succès. ps affiche les conteneurs.','sudo sh -c "cd /opt/buildapps && docker compose ps"','VM 1'],
['Chercher une erreur','logs affiche les messages de Nextcloud. --tail 20 limite la lecture aux vingt dernières lignes. Gardez ces messages privés.','sudo sh -c "cd /opt/buildapps && docker compose logs --tail 20 nextcloud"','VM 1']],
'Vérifiez que Nextcloud fonctionne et que PostgreSQL indique healthy. Un conteneur qui redémarre en boucle demande une lecture de ses journaux.','compute',[yaml,'  nextcloud:',15],
'install-compute.sh génère les secrets puis lance les services. up crée ou met à jour les conteneurs, -d les laisse actifs et --build construit notamment le bureau Ubuntu depuis desktop/Dockerfile.')
lesson('dns','Les adresses web','Comment trouver le bon site ?',
'Le DNS est un annuaire. Pour drive.example.com, il donne l’adresse publique de VM 1. Le navigateur contacte ensuite cette adresse et précise le nom du site demandé.',
['pc|drive.example.com|Nom demandé','net|DNS · entrée A|Donne une adresse IPv4','app|VM 1|203.0.113.10'],
[['Associer six noms à une IP','Dans la zone DNS de votre domaine, créez six entrées A pour lab, drive, proxy, portainer, remote et monitor. Indiquez la même IPv4 publique d’Ubuntu. Le kit portable utilise le mode DNS uniquement.'],
['Vérifier un nom','Remplacez example.com par votre domaine. getent interroge le système de résolution de noms et ahostsv4 demande les adresses IPv4. Répétez le test pour les six noms.','getent ahostsv4 drive.example.com','VM 1 · exemple',false],
['Lire la destination interne','Dans routes.json, la ligne drive désigne nextcloud sur son port interne 80. Le dernier champ /status.php sert au contrôle de disponibilité. Le proxy utilise le nom demandé pour choisir cette destination.']],
'Les six noms doivent renvoyer l’IP publique d’Ubuntu. Vérifiez aussi qu’aucun ancien enregistrement IPv6 AAAA ne dirige vers une autre machine.','dns',['routes.json',1,8],
'La création des entrées DNS reste manuelle. L’atelier génère le tableau des valeurs et les six commandes de contrôle avec votre domaine.')
lesson('https','La connexion HTTPS','Qui protège la connexion ?',
'Le navigateur vérifie le certificat du site et chiffre les échanges jusqu’au proxy. Ce programme reçoit la demande et la transmet à la bonne application.',
['pc|Navigateur|HTTPS · port 443','net|Proxy Nginx|Reconnaît drive','app|Nextcloud|Port interne 80'],
[['Préparer la validation','Pour le kit DNS uniquement, autorisez les ports TCP 80 et 443 vers VM 1. Le port 80 permet à Let’s Encrypt de vérifier le contrôle du domaine. Gardez les ports internes privés.'],
['Comprendre la publication','Certbot demande un certificat pour les six noms. scripts/tls.py le transmet à Nginx Proxy Manager et associe chaque nom à sa destination. Une publication peut interrompre brièvement le proxy.'],
['Tester une adresse','Remplacez le domaine. curl -I demande les en-têtes via HTTPS. Une réponse 200 ou une redirection vers la connexion est attendue. Une erreur de certificat doit être corrigée avant de continuer.','curl -I https://drive.example.com','Terminal · exemple',false]],
'Une erreur 502 signifie généralement que le proxy a répondu mais que la destination pose problème. Vérifiez le service et son port.','dns',['publish-https.sh',1,10],
'Après vérification du DNS, sudo bash /opt/buildapps/publish-https.sh admin@example.com lance la publication avec votre adresse e-mail. Prévoyez le renouvellement avant expiration. Le laboratoire initial utilisait Cloudflare Origin CA. La variante Let’s Encrypt reste à valider de bout en bout.')
lesson('access','Les six interfaces','Quelle adresse ouvrir ?',
'Le début de chaque adresse indique l’outil souhaité. Remplacez example.com par votre domaine. Chaque application protégée possède son propre compte.',
['pc|lab|Site de test','folder|drive|Fichiers','app|remote|Bureau Ubuntu'],
[['Afficher le site et les fichiers','lab.example.com ouvre le site de test. drive.example.com ouvre Nextcloud. Avec buildadmin, cherchez le dossier NAS Documents.'],
['Ouvrir un bureau distant','Sur remote.example.com, le compte guacadmin ouvre Guacamole. Choisissez Ubuntu XFCE desktop. La passerelle guacd transmet le clavier et l’écran via le protocole RDP au conteneur desktop.'],
['Administrer et surveiller','proxy gère les adresses web. portainer affiche et pilote les conteneurs. monitor ouvre Uptime Kuma, qui teste leur disponibilité. Ne montrez jamais les identifiants sur un écran partagé.']],
'Le site lab est public. Les cinq autres interfaces demandent une connexion. Gardez les mots de passe dans un gestionnaire privé.','access',['scripts/examples.py',15,10],
'Les comptes sont initialisés par scripts/service-admin.py. Pour retrouver les identifiants, utilisez show-credentials.sh sur VM 1 uniquement en privé. L’atelier donne les liens et la commande.')
lesson('demo','La preuve par le fichier','Peut-on retrouver bonjour.txt ?',
'Nous allons vérifier le trajet annoncé au départ. Utilisez un petit fichier sans information personnelle et un nom qui n’existe pas encore dans le dossier.',
['pc|Navigateur|Envoyer bonjour.txt','folder|NAS Documents|Dossier Nextcloud','disk|Debian|Retrouver bonjour.txt'],
[['Créer un fichier reconnaissable','Dans un éditeur de texte, écrivez « Bonjour depuis le cloud » et enregistrez le fichier sous bonjour.txt.'],
['Le déposer dans le bon dossier','Ouvrez drive, entrez dans NAS Documents et ajoutez le fichier. Un dépôt à la racine de Nextcloud ne teste pas ce partage.'],
['Le lire depuis la deuxième machine','cat affiche le contenu du fichier. Si son nom a changé, utilisez sudo ls -l /srv/buildapps/documents pour le retrouver.','sudo cat /srv/buildapps/documents/bonjour.txt','VM 2 · Debian'],
['Vérifier les autres liaisons','verify.sh contrôle le plan Compose, le proxy, un fichier de preuve NFS et le droit d’écriture de Nextcloud.','sudo bash /opt/buildapps/verify.sh','VM 1 · Ubuntu']],
'La même phrase doit apparaître sur Debian. Cette observation confirme le trajet du fichier. Pour contrôler les deux disques, relisez /proc/mdstat.','demo',['verify.sh',1,10],
'Le script vérifie plusieurs services à la fois. L’atelier propose aussi la session graphique et une panne contrôlée du site de test.')
lesson('change','Modifier un fichier','Comment changer la page web ?',
'Le site de test lit website.html. Modifions une phrase dans la copie active pour voir le lien entre un fichier sur Ubuntu et la page dans le navigateur.',
['folder|website.html|Sur Ubuntu','app|Nginx|Lit index.html','pc|lab|Affiche la phrase'],
[['Sauvegarder la page actuelle','cp copie le fichier. -i vous demande confirmation si la sauvegarde existe déjà. Gardez la sauvegarde originale.','sudo cp -i /opt/buildapps/website.html /opt/buildapps/website.html.avant','VM 1 · laboratoire de test'],
['Modifier une phrase','Si nano est installé, changez le texte entre les balises du titre. Ctrl + O puis Entrée enregistre le fichier. Ctrl + X ferme nano. Rechargez le site lab.','sudo nano /opt/buildapps/website.html','VM 1'],
['Revenir à la version sauvegardée','Après vérification de la sauvegarde, copiez-la sur le fichier actif. Si le site garde l’ancien contenu après actualisation, recréez uniquement website pendant une pause.','sudo cp -i /opt/buildapps/website.html.avant /opt/buildapps/website.html','VM 1 · restauration']],
'Le texte de départ doit réapparaître. Dans le plan, :ro signifie que le conteneur lit le fichier sans pouvoir le modifier.','change',[yaml,'  website:',5],
'Pour conserver la modification lors d’une réinstallation, adaptez aussi website.html dans votre copie du kit. Pour recréer uniquement le site, utilisez docker compose up -d --force-recreate website depuis /opt/buildapps avec les droits administrateur.')
lesson('cleanup','Arrêt et reprise','Que reste-t-il après un arrêt ?',
'Arrêter les applications coupe leur accès. Les disques et les fichiers restent en place. Les ressources réservées chez le fournisseur peuvent toujours être facturées.',
['app|Arrêt|Accès interrompu','disk|Volumes|Fichiers conservés','pc|Reprise|Nouvelle vérification'],
[['Préparer la pause','Prévenez les personnes connectées, terminez les transferts et vérifiez vos sauvegardes. Pour une présentation, lisez simplement les commandes.'],
['Arrêter les applications du laboratoire','stop arrête les conteneurs sans supprimer leurs volumes. Cette commande rend les services indisponibles. Laissez le NAS en marche.','sudo sh -c "cd /opt/buildapps && docker compose stop"','VM 1 · interruption',false],
['Reprendre et vérifier','Vérifiez d’abord que VM 2 et son partage sont disponibles. up -d relance les services. Attendez leur démarrage avant de refaire le test du fichier.','sudo sh -c "cd /opt/buildapps && docker compose up -d"','VM 1 · reprise']],
'Relisez bonjour.txt depuis Nextcloud. Vous pouvez maintenant expliquer où il est conservé et comment il arrive dans le navigateur.','cleanup',['verify.sh',1,10],
'Pour une suppression définitive, vérifiez d’abord vos sauvegardes. L’atelier indique les ressources dédiées à supprimer manuellement. Ne supprimez jamais les volumes pour résoudre une panne.')
const icons={
 pc:'M5 6h38v27H5z M17 41h14 M24 33v8 M11 13h26 M12 20h8',
 app:'M6 6h36v15H6z M6 27h36v15H6z M12 13h2m5 0h2m8 0h7M12 34h2m5 0h2m8 0h7',
 disk:'M6 11a18 7 0 1 0 36 0a18 7 0 1 0 -36 0v25a18 7 0 0 0 36 0V11M6 23a18 7 0 0 0 36 0',
 folder:'M4 39V9h15l5 6h20v24z M4 21h40',
 net:'M17 4h14v12H17z M3 31h14v12H3z M31 31h14v12H31z M24 16v8M10 31v-7h28v7'
}
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const pad=n=>String(n).padStart(2,'0')
const groups={0:'Comprendre',3:'Préparer le stockage',6:'Installer les applications',9:'Ouvrir les services',12:'Expérimenter'}
const notes=['services ouvre la liste des applications du projet.','website est le nom du service. Les lignes décalées en dessous décrivent ce site.','image indique le modèle à télécharger. nginx sert la page et alpine désigne ici sa version légère.','restart demande un redémarrage automatique, sauf après un arrêt volontaire.','volumes commence la liste des fichiers ou dossiers reliés au conteneur.','Avant le premier deux-points, ./website.html est le fichier sur Ubuntu. Ensuite vient son chemin dans le conteneur. ro impose la lecture seule.']
function reader(){
 const lines=files[yaml].split('\n'),start=lines.indexOf('  website:')
 return '<section class="reader"><small>stacks/compose.yaml · extrait</small>'+[1,start,start+1,start+2,start+3,start+4].map((n,i)=>'<button data-line="'+i+'" aria-pressed="'+(!i)+'"><span>'+pad(n+1)+'</span>'+esc(lines[n])+'</button>').join('')+'<p aria-live="polite" id="note">'+notes[0]+'</p></section>'
}
function excerpt([name,from,size]){
 const lines=files[name].split('\n')
 const n=typeof from==='number'?from-1:lines.findIndex(s=>s.includes(from))
 return '<details><summary>Lire le fichier · '+name+'</summary><pre>'+lines.slice(n,n+size).map((l,j)=>pad(n+j+1)+'   '+esc(l)).join('\n')+'</pre><a href="https://github.com/ELMRABET-Abdelali/virtualisation/blob/main/cloud-lab/'+name+'#L'+(n+1)+'" target="_blank" rel="noopener">Ouvrir le fichier complet sur GitHub ↗</a></details>'
}
function diagram(p){
 return '<figure class="'+(['services','access'].includes(p.id)?'parallel':'')+'">'+p.path.map(v=>{
 const [key,title,info]=v.split('|')
 return '<div class="'+key+'"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="'+icons[key]+'"/></svg><b>'+title+'</b><span>'+info+'</span></div>'
 }).join('')+'</figure>'
}
let index=0
function render(){
 const hash=location.hash.slice(1)
 if(hash==='fichiers')return location.replace('atelier.html#fichiers')
 index=Math.max(0,pages.findIndex(p=>p.id===hash))
 const p=pages[index],next=pages[(index+1)%pages.length],prev=pages[index-1]
 document.title=p.title+' · VirtLab'
 $('.track div').style.width=(index+1)*100/pages.length+'%'
 $('nav').innerHTML=pages.map((q,i)=>(groups[i]?'<small>'+groups[i]+'</small>':'')+'<a href="#'+q.id+'" '+(i===index?'aria-current="step"':'')+'>'+pad(i+1)+'　'+q.label+'</a>').join('')
 $('#prev').href='#'+(prev?.id||'intro')
 $('#prev').style.visibility=prev?'visible':'hidden'
 $('#prev').textContent='← Précédent'
 $('#next').href='#'+next.id
 $('#next').textContent=(index===pages.length-1?'Revoir le parcours':next.label)+' →'
 $('#count').textContent=pad(index+1)+' / '+pages.length
 $('main').innerHTML='<small>Cloud privé　 /　 '+pad(index+1)+'　 '+p.label+'</small><h1>'+p.title+'</h1><p class="lead">'+p.lead+'</p>'+
 (p.id==='yaml'?reader():diagram(p))+
 '<h2>'+ (index===0?'Le trajet en trois étapes':'Pas à pas')+'</h2><ol>'+p.steps.map(([title,desc,cmd,where,copy=true],i)=>
 '<li><strong>'+title+'</strong><p>'+desc+'</p>'+(cmd?'<section class="cmd"><div>'+where+(copy?'<button data-copy="'+i+'">Copier</button>':'')+'</div><pre>'+esc(cmd)+'</pre></section>':'')+'</li>').join('')+'</ol><section class="check"><strong>À vérifier</strong><p>'+p.check+'</p></section>'+
 (p.source?excerpt(p.source):'')+'<details '+(!index?'open':'')+'><summary>'+(index?'Ce que fait le kit':'Pour refaire le parcours')+'</summary><p>'+p.auto+'</p><a href="atelier.html#'+(index?p.lab:'intro')+'">Ouvrir l’atelier pratique ↗</a></details>'
 scrollTo(0,0)
 $('main').focus({preventScroll:true})
}
$('#plan').onclick=()=>$('dialog').showModal()
$('#close').onclick=()=>$('dialog').close()
$('nav').onclick=()=>$('dialog').close()
$('#screen').onclick=async()=>{try{document.fullscreenElement?await document.exitFullscreen():await document.documentElement.requestFullscreen()}catch{$('#screen').textContent='F11'}}
if(!document.fullscreenEnabled)$('#screen').hidden=true
$('main').onclick=async e=>{
 const btn=e.target.closest('button')
 if(!btn)return
 if(btn.hasAttribute('data-line')){
  $('.reader [aria-pressed=true]').setAttribute('aria-pressed','false')
  btn.setAttribute('aria-pressed','true')
  $('#note').textContent=notes[btn.dataset.line]
 }else{
  try{await navigator.clipboard.writeText(pages[index].steps[btn.dataset.copy][2]);btn.textContent='Copié ✓'}catch{btn.textContent='Sélectionnez le texte'}
  setTimeout(()=>btn.textContent='Copier',1800)
 }
}
addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey||$('dialog').open||getSelection().toString())return
 if(e.key==='ArrowRight')$('#next').click()
 if(e.key==='ArrowLeft'&&index)$('#prev').click()
})
addEventListener('hashchange',render)
render()
