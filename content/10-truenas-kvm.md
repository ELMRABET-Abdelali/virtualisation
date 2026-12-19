# TP 10 : Appliance de Stockage - TrueNAS sur KVM

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


> **Compatibilité avec le VM Akamai actuel :** le prévol ne trouve ni `vmx`/`svm` ni `/dev/kvm`. Ne lancez pas ces étapes KVM/Xen/TrueNAS dans ce VM. Elles demandent un hôte ou une offre compatible avec la virtualisation imbriquée.


## Le Scénario
**Lundi matin, semaine suivante chez WebCorp.**
Alice revient de réunion avec une annonce :
*"Junior, ce qu'on a fait avec NFS à la main, ça marche. Mais la direction veut une solution de stockage professionnelle pour la production : interface web, snapshots automatiques, monitoring des disques, support ZFS natif... Bref, un **NAS** (Network Attached Storage) digne de ce nom."*

Elle vous montre le site de **TrueNAS** :
*"C'est une distribution Linux/FreeBSD spécialisée dans le stockage. On peut l'installer comme une VM dans notre KVM existant. Télécharge l'ISO depuis le site officiel, installe-le, et configure-nous un partage NFS via l'interface web. C'est comme notre TP NFS, mais en mode 'Enterprise'."*

**Vos Objectifs :**
1.  Télécharger l'ISO officielle de TrueNAS SCALE (version Linux).
2.  Créer et installer une VM dédiée via KVM (Libvirt).
3.  Configurer le stockage (Pool ZFS) via l'interface web.
4.  Créer un partage NFS accessible par nos conteneurs LXC.

---

## Théorie : Pourquoi TrueNAS ?

| Critère           | NFS Manuel (TP 09)                    | TrueNAS                                  |
| :---------------- | :------------------------------------ | :--------------------------------------- |
| **Installation**  | Apt install + config texte            | ISO dédiée + interface web               |
| **Système de fichiers** | ext4 / xfs                      | ZFS (auto-réparation, compression, snapshots) |
| **Interface**     | Ligne de commande uniquement          | Interface Web complète + CLI             |
| **Monitoring**    | Aucun (il faut scripter)             | Dashboards intégrés (disques, réseau, CPU) |
| **Protocoles**    | NFS uniquement                        | NFS, SMB/CIFS, iSCSI, S3, FTP...        |
| **Snapshots**     | Manuels                               | Automatiques et planifiés                |
| **Cas d'usage**   | Lab d'apprentissage                   | Production / PME / Homelab               |

*TrueNAS SCALE est basé sur Debian Linux (contrairement à TrueNAS CORE qui est basé sur FreeBSD).*

---

## Étape 1 : Téléchargement de l'ISO

### 1.1 Depuis le site officiel
Rendez-vous sur le site officiel pour télécharger la dernière version stable de TrueNAS SCALE :

```bash
# Création du dossier pour les ISOs
sudo mkdir -p /data/vms/iso

# Téléchargement de TrueNAS SCALE (vérifiez le lien sur https://www.truenas.com/download-truenas-scale/)
cd /data/vms/iso
sudo wget -O truenas-scale.iso "https://download.sys.truenas.net/TrueNAS-SCALE-Dragonfish/24.04.2.2/TrueNAS-SCALE-24.04.2.2.iso"
```

*Note : Le lien peut changer avec les nouvelles versions. Vérifiez toujours sur le site officiel : `https://www.truenas.com/download-truenas-scale/`.*

---

## Étape 2 : Création de la VM avec Libvirt

### 2.1 Création du disque virtuel
TrueNAS a besoin d'un disque pour le système ET d'un disque supplémentaire pour le stockage (Pool ZFS).

```bash
# Disque système (20 Go suffisent)
sudo qemu-img create -f qcow2 /data/vms/truenas_system.qcow2 20G

# Disques de stockage (2 disques de 50 Go pour faire un Pool ZFS en miroir)
sudo qemu-img create -f qcow2 /data/vms/truenas_data1.qcow2 50G
sudo qemu-img create -f qcow2 /data/vms/truenas_data2.qcow2 50G
```

### 2.2 Création de la VM (Mode Installation)
Nous utilisons `virt-install` pour créer la VM et booter sur l'ISO.

```bash
sudo virt-install \
  --name TrueNAS \
  --memory 8192 \
  --vcpus 2 \
  --disk path=/data/vms/truenas_system.qcow2,format=qcow2,bus=virtio \
  --disk path=/data/vms/truenas_data1.qcow2,format=qcow2,bus=virtio \
  --disk path=/data/vms/truenas_data2.qcow2,format=qcow2,bus=virtio \
  --cdrom /data/vms/iso/truenas-scale.iso \
  --os-variant generic \
  --network network=default \
  --graphics vnc,listen=0.0.0.0,port=5910 \
  --noautoconsole \
  --boot cdrom
```

**Explication des paramètres clés :**

| Paramètre            | Rôle                                                         |
| :-------------------- | :----------------------------------------------------------- |
| `--memory 8192`       | 8 Go de RAM (TrueNAS + ZFS en ont besoin, minimum 8 Go)     |
| `--disk ... system`   | Disque système (20 Go pour l'OS)                             |
| `--disk ... data1/2`  | 2 disques de données pour le Pool ZFS                        |
| `--cdrom`             | L'ISO d'installation (le "CD virtuel")                       |
| `--boot cdrom`        | Démarre sur le CD pour l'installation                        |
| `--graphics vnc,:5910`| Console VNC sur le port 5910                                 |

---

## Étape 3 : Installation de TrueNAS

### 3.1 Connexion VNC
Ouvrez votre client VNC et connectez-vous à `localhost:5910`.

### 3.2 Procédure d'Installation
L'installateur TrueNAS est en mode texte (curseur bleu).

1.  **Welcome :** Sélectionnez `1 Install/Upgrade` → Entrée.
2.  **Choix du disque :** 
    *   Vous verrez **3 disques** (vda: 20G, vdb: 50G, vdc: 50G).
    *   Sélectionnez **vda (20G)** uniquement avec `Espace` → Entrée.
    *   *Les disques vdb et vdc seront utilisés plus tard pour le stockage (Pool ZFS).*
3.  **Avertissement :** Il prévient que le disque sera effacé → `Yes`.
4.  **Mot de passe Admin :** Choisissez un mot de passe pour l'interface web (ex: `[mot de passe unique choisi dans l'installateur]`).
    *   Selon la version, on vous demandera de choisir entre création d'un utilisateur admin ou utiliser root. Choisissez la méthode proposée par défaut.
5.  **Boot via UEFI ou BIOS :** Choisissez `Boot via BIOS` (plus compatible avec notre environnement KVM).
6.  **Installation en cours :** Attendez la fin de la barre de progression.
7.  **Installation Complete :** Sélectionnez `3 Reboot System`.

### 3.3 Après le Reboot
**Important :** Après le reboot, la VM va essayer de booter à nouveau sur le CD. Il faut le retirer.

```bash
# Depuis votre hôte Ubuntu, éjectez le CD
sudo virsh change-media TrueNAS --path /data/vms/iso/truenas-scale.iso --eject

# Si la VM est bloquée, forcez un arrêt et redémarrage
sudo virsh shutdown TrueNAS  # arrêt gracieux; destroy coupe brutalement l'alimentation
sudo virsh start TrueNAS
```

### 3.4 Premier Démarrage
Reconnectez-vous en VNC (`localhost:5910`). Après le boot, TrueNAS affiche un écran texte avec :
*   L'adresse IP obtenue par DHCP (ex: `192.168.122.x`)
*   Le message "The web interface is at: http://192.168.122.x"

**Notez cette IP !** C'est votre porte d'entrée.

---

## Étape 4 : Configuration via l'Interface Web

### 4.1 Accès à l'interface
Ouvrez un navigateur sur votre hôte Ubuntu et accédez à :
```
http://192.168.122.x
```
*(Remplacez par l'IP affichée dans la console VNC)*

**Identifiants :**
*   **Utilisateur :** `admin` (ou `root` selon la version)
*   **Mot de passe :** Celui choisi à l'installation (`[mot de passe unique choisi dans l'installateur]`)

### 4.2 Création du Pool de Stockage (ZFS)
C'est la première étape cruciale : assembler nos 2 disques en un Pool ZFS.

1.  Dans le menu latéral : **Storage** → **Create Pool**.
2.  **Nom du Pool :** `DataPool`
3.  **Configuration des disques :**
    *   Vous verrez vos 2 disques disponibles (`vdb` 50G et `vdc` 50G).
    *   **Layout :** Sélectionnez **Mirror** (Miroir = RAID 1).
    *   Glissez les 2 disques dans le "Data VDev".
4.  **Confirmez** la création.

*Résultat : Un Pool ZFS de ~50 Go (miroir) avec auto-réparation, compression et snapshots intégrés !*

**Pourquoi Mirror ?**
| Mode      | Disques | Espace Utilisable   | Tolérance |
| :-------- | :------ | :------------------- | :-------- |
| Stripe    | 2       | 100 Go (50+50)       | 0 panne   |
| **Mirror**| **2**   | **50 Go**            | **1 panne** |
| RAID-Z1   | 3+      | N-1 disques          | 1 panne   |

---

## Étape 5 : Création du Partage NFS

### 5.1 Créer un Dataset (Dossier ZFS)
Un Dataset est comme un dossier intelligent avec ses propres quotas, permissions et snapshots.

1.  **Storage** → Cliquez sur votre Pool `DataPool` → **Add Dataset**.
2.  **Nom :** `partage_nfs`
3.  **Share Type :** Generic (ou NFS selon la version).
4.  **Sauvegardez.**

### 5.2 Configurer le Partage NFS
1.  Dans le menu : **Shares** → **UNIX Shares (NFS)** → **Add**.
2.  **Path :** Parcourez et sélectionnez `/mnt/DataPool/partage_nfs`.
3.  **Maproot User :** aucun (ne pas mapper les clients vers `root`)
4.  **Maproot Group :** aucun, sauf besoin spécifique documenté
5.  **Authorized Networks :** `10.0.3.0/24` (le réseau de nos conteneurs LXC).
6.  **Sauvegardez.**

### 5.3 Activer le Service NFS
1.  **Services** (dans le menu latéral).
2.  Trouvez **NFS** → Activez le toggle.
3.  Cochez **Start Automatically** pour que le service démarre au boot.

---

## Étape 6 : Connexion des Conteneurs LXC au TrueNAS

### 6.1 Vérification de la connectivité réseau
Nos conteneurs LXC (10.0.3.x) et la VM TrueNAS (192.168.122.x) sont sur des réseaux différents. Il faut vérifier que la communication passe via l'hôte Ubuntu (qui fait office de routeur).

```bash
# Depuis l'hôte, vérifions que les deux réseaux sont accessibles
ping -c 2 10.0.3.10       # node1 (LXC)
ping -c 2 192.168.122.x   # TrueNAS (KVM)
```

Si les conteneurs ne peuvent pas joindre TrueNAS, il faut activer le forwarding IP :

```bash
# Activer le routage sur l'hôte
sudo sysctl -w net.ipv4.ip_forward=1

# Rendre permanent (si pas déjà fait)
echo "net.ipv4.ip_forward=1" | sudo tee -a /etc/sysctl.conf

# Ajouter une règle de routage pour que les conteneurs atteignent le réseau KVM
sudo iptables -t nat -A POSTROUTING -s 10.0.3.0/24 -d 192.168.122.0/24 -j MASQUERADE
```

### 6.2 Test depuis un conteneur
```bash
# Depuis node2, testons la connexion
sudo lxc-attach -n node2

# Ajout d'une route vers le réseau KVM (si nécessaire)
ip route add 192.168.122.0/24 via 10.0.3.1

# Ping du TrueNAS
ping -c 2 192.168.122.x

# Voir les exports NFS du TrueNAS
showmount -e 192.168.122.x

exit
```

### 6.3 Montage du partage TrueNAS
```bash
# Sur node2
sudo lxc-attach -n node2

# Créer le point de montage
mkdir -p /mnt/truenas

# Monter le partage NFS TrueNAS
mount -t nfs 192.168.122.x:/mnt/DataPool/partage_nfs /mnt/truenas

# Test
echo "Hello TrueNAS depuis node2 !" > /mnt/truenas/test_node2.txt
ls -la /mnt/truenas/

exit
```

```bash
# Même chose sur node3
sudo lxc-attach -n node3

mkdir -p /mnt/truenas
mount -t nfs 192.168.122.x:/mnt/DataPool/partage_nfs /mnt/truenas

# Vérification : le fichier de node2 doit être visible
cat /mnt/truenas/test_node2.txt

exit
```

---

## Étape 7 : Fonctions Avancées TrueNAS

### 7.1 Snapshots Automatiques
L'un des gros avantages de TrueNAS sur le NFS manuel.

1.  **Data Protection** → **Periodic Snapshot Tasks** → **Add**.
2.  **Dataset :** `DataPool/partage_nfs`
3.  **Lifetime :** 2 semaines.
4.  **Schedule :** Toutes les heures (ou quotidien).
5.  **Sauvegardez.**

*TrueNAS va automatiquement créer des snapshots ZFS. Si un fichier est supprimé par erreur, il suffit de le restaurer !*

### 7.2 Monitoring
Dans le **Dashboard** principal de TrueNAS, vous pouvez observer :
*   **CPU / RAM** : utilisation en temps réel.
*   **Disques** : Santé S.M.A.R.T., températures.
*   **Réseau** : Débit des interfaces.
*   **Pool ZFS** : Espace utilisé, état du miroir.

### 7.3 Alertes
TrueNAS peut envoyer des alertes par email si :
*   Un disque montre des signes de défaillance.
*   Le Pool ZFS est dégradé (un disque du miroir est tombé).
*   L'espace disque est presque plein.

Configuration : **System Settings** → **Alert Settings**.

---

## Étape 8 : Gestion de la VM TrueNAS avec Virsh

### 8.1 Commandes utiles
Puisque TrueNAS est une VM Libvirt, nous pouvons la gérer comme toute autre VM :

```bash
# Lister les VMs
sudo virsh list --all

# Arrêt propre de TrueNAS
sudo virsh shutdown TrueNAS

# Démarrage
sudo virsh start TrueNAS

# Autostart (démarre avec le serveur)
sudo virsh autostart TrueNAS

# Snapshot de la VM entière (niveau hyperviseur)
sudo virsh snapshot-create-as TrueNAS "apres_config_nfs" "Config NFS terminée"
sudo virsh snapshot-list TrueNAS
```

---

## Comparaison Finale : NFS Manuel vs TrueNAS

| Critère             | NFS Manuel (TP 09)           | TrueNAS (TP 10)                           |
| :------------------ | :--------------------------- | :----------------------------------------- |
| **Temps d'install** | 5 minutes                    | 30 minutes                                 |
| **Stockage**        | ext4 (basique)               | ZFS (enterprise)                            |
| **Interface**       | Fichiers texte               | Web GUI complète                            |
| **Snapshots**       | Manuels                      | Automatiques + planifiés                    |
| **Monitoring**      | Aucun                        | Dashboard intégré                           |
| **Protocoles**      | NFS seul                     | NFS, SMB, iSCSI, S3, FTP                   |
| **Idéal pour**      | Apprendre, petits labs       | Production, PME, Homelab sérieux            |

---

## Validation de la Mission

```bash
# 1. La VM TrueNAS tourne
sudo virsh list | grep TrueNAS

# 2. L'interface web est accessible
curl -s -o /dev/null -w "%{http_code}" http://192.168.122.x
# Résultat attendu : 200

# 3. Le partage NFS est accessible depuis les conteneurs
sudo lxc-attach -n node2 -- ls /mnt/truenas/
sudo lxc-attach -n node3 -- ls /mnt/truenas/
```

---

## Conclusion & Transition

Alice est impressionnée : *"Un NAS professionnel avec ZFS, snapshots automatiques et interface web, le tout dans une VM KVM. C'est exactement ce dont on a besoin en production."*

**Récapitulatif de l'infrastructure complète :**
```
Hôte Ubuntu (Bare Metal) 
│
├── KVM / Libvirt
│   ├── XCP-ng-Managed (Hyperviseur Xen)
│   └── TrueNAS (Appliance de Stockage)
│       ├── vda: Système (20 Go)
│       └── vdb+vdc: Pool ZFS Mirror (50 Go)
│           └── partage_nfs → NFS Export
│
└── LXC (Conteneurs)
    ├── node1 (10.0.3.10) — Serveur NFS local
    ├── node2 (10.0.3.20) — Client NFS + /mnt/truenas
    └── node3 (10.0.3.30) — Client NFS + /mnt/truenas
```

**Dans le prochain et dernier TP (TP 11)**, nous allons couronner cette infrastructure en déployant un **cluster Kubernetes (K3s)** directement dans nos conteneurs LXC. L'orchestration de conteneurs applicatifs au-dessus de conteneurs système — le sommet de la pyramide !