# TP 05 : Virtualisation Bas Niveau - KVM, QEMU & Nested Virt

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


> **Compatibilité avec le VM Akamai actuel :** le prévol ne trouve ni `vmx`/`svm` ni `/dev/kvm`. Ne lancez pas ces étapes KVM/Xen/TrueNAS dans ce VM. Elles demandent un hôte ou une offre compatible avec la virtualisation imbriquée.


## Variante testée : QEMU sans KVM

Le 19 décembre 2026, QEMU 8.2.2 a exécuté un mini programme x86 dans une machine émulée avec TCG. Aucun système invité complet n'a encore été installé. Voir le chapitre 12 pour reproduire ce test. Les étapes d'installation XCP-ng ci-dessous exigent toujours KVM.

## Le Scénario
**Lundi matin chez WebCorp.**
Votre volume RAID `/data` est prêt. Alice vous convoque dans son bureau avec un air comploteur.
*"Junior, on envisage de migrer une partie de notre infrastructure vers **XCP-ng (Xen)** plus tard. Mais avant d'acheter des serveurs dédiés, je veux que tu testes l'installation de cet hyperviseur... à l'intérieur de notre serveur Linux actuel !"*

Vous écarquillez les yeux. Un hyperviseur DANS un hyperviseur ?
*"Exactement,"* sourit-elle. *"Ça s'appelle la **Virtualisation Imbriquée (Nested Virtualization)**. Je veux que tu utilises KVM et QEMU pour faire tourner une VM qui sera elle-même un serveur XCP-ng. Donne-lui 50 Go de disque. Si tu réussis ça, tu es un chef."*

**Vos Objectifs :**
1.  Vérifier la compatibilité matérielle (KVM).
2.  Manipuler les disques virtuels de grande taille (50 Go).
3.  Lancer une installation complexe (XCP-ng) via QEMU en ligne de commande.
4.  Préparer le terrain pour le futur module Xen.

---

## Étape 1 : Vérification du Moteur (Architecture)

**Théorie :**
*   **KVM (Kernel-based Virtual Machine) :** Transforme votre Linux en Hyperviseur Type 1.
*   **Nested Virtualization :** La capacité de faire passer les instructions processeur (VT-x/AMD-V) à travers la VM pour que la VM puisse elle-même virtualiser.

### 1.1 Est-ce que mon CPU est prêt ?
Pour supporter la virtualisation, le CPU doit avoir les instructions `vmx` (Intel) ou `svm` (AMD).

```bash
# Vérification sommaire
grep -E -c "(vmx|svm)" /proc/cpuinfo
# Si le résultat est > 0 : C'est bon !
```

### 1.2 Installation des outils
On installe le paquet principal et les utilitaires.

```bash
sudo apt update
sudo apt install -y qemu-kvm qemu-utils
```

### 1.3 Vérification KVM
```bash
ls -l /dev/kvm
```
*Si vous voyez `/dev/kvm`, c'est gagné.*

---

## Étape 2 : Le Stockage Virtuel (`qemu-img`)

**Contexte :** XCP-ng a besoin d'espace. Alice a demandé **50 Go**.
Pas de panique, avec le format **QCOW2**, le fichier ne prendra que la place réellement utilisée (quelques Mo au début).

### 2.2 Création du disque
```bash
# Créons un dossier pour nos VMs (sur le RAID RAID 61 sécurisé !)
sudo mkdir -p /data/vms
sudo chown junior:junior /data/vms

# Création d'un disque QCOW2 de 50 Go
qemu-img create -f qcow2 /data/vms/xcp_ng_disk.qcow2 50G
```

### 2.3 Inspection
Regardez les infos du fichier.
```bash
qemu-img info /data/vms/xcp_ng_disk.qcow2
# virtual size: 50 GiB
# disk size: quelques Ko (Magique !)
```

---

## Étape 3 : Le Lancement Manuel (Installation)

**Contexte :** Nous téléchargeons l'ISO d'installation de XCP-ng 8.3.

### 3.1 Téléchargement de l'ISO
```bash
cd /data/vms
# Téléchargement de l'ISO XCP-ng (Lien officiel)
wget -O xcp-ng-8.3.iso "https://mirrors.xcp-ng.org/isos/8.3/xcp-ng-8.3.0-20250606.iso?https=1"
```

### 3.1.2 Téléchargement de l'image qcow2 de base de données Oracle (Optionnel!)

#### 1. Préparation du système

Tout d'abord, assurez-vous que votre système est à jour et que Python ainsi que son gestionnaire de paquets (`pip`) sont bien installés :

Bash

```bash
# Mise à jour de la liste des paquets
sudo apt update 

# Installation de Python 3 et des dépendances nécessaires
sudo apt install python3 python3-pip python3-full -y
```

#### 2. Installation de l'outil de téléchargement (gdown)

Comme les versions récentes d'Ubuntu protègent l'environnement système, nous installons `gdown` en utilisant l'option `--break-system-packages` pour permettre une installation rapide :

Bash

```bash
python3 -m pip install gdown --break-system-packages
```

#### 3. Téléchargement de l'image Oracle

Une fois l'outil installé, lancez la commande suivante pour télécharger le fichier `.qcow2`. Ce fichier étant volumineux (plusieurs Go), le téléchargement peut prendre un certain temps selon votre connexion :

Bash

```bash
python3 -m gdown 1q5BAAJYpEHcAKiJQ6BtKN24eG8LDXvGu
```
#### Note:

- **Espace Disque :** Assurez-vous d'avoir au moins **20 Go** d'espace libre avant de commencer.
    
- **Nom du fichier :** Le fichier téléchargé contiendra probablement des espaces (ex: `'Oracle Database...'.qcow2`). Pour l'utiliser facilement, vous pouvez le renommer avec cette commande :

```bash
# Syntaxe : mv 'nom_du_fichier_source' /chemin/de/destination/nouveau_nom
mv 'oracle23ai_test.qcow2' /data/vms/oracle23ai.qcow2
```

### 3.2 La Commande "Installation" (À utiliser une seule fois)
Pour la première mise en route, nous devons insérer le CD virtuel et démarrer dessus (`-boot d`) pour lancer l'installateur.

*   **RAM :** 4 Go (4096 Mo) minimum.
*   **CPU :** `-cpu host` (Crucial pour XCP-ng).

```bash
# COMMANDE 1 : MODE INSTALLATION
# (Ne lancez ceci que pour installer ! Si vous relancez ça plus tard, vous réinstallez tout)
sudo qemu-system-x86_64 \
-name "XCP-ng-Installer" \
-daemonize \
-enable-kvm \
-cpu host \
-m 4096 \
-smp 2 \
-drive file=/data/vms/xcp_ng_disk.qcow2,format=qcow2,if=virtio \
-cdrom /data/vms/xcp-ng-8.3.iso \
-boot d \
-vnc :5 \
-vga std \
-netdev user,id=net0,hostfwd=tcp::2222-:22,hostfwd=tcp::8080-:80 \
-device virtio-net-pci,netdev=net0
```

*Note : Le terminal va rester bloqué tant que la VM tourne. C'est normal.*

---

## Étape 4 : Bascule en Production

### 4.1 L'Installation Graphique (VNC)
La VM tourne, mais elle attend vos ordres.

1.  Ouvrez votre client VNC sur `localhost:5905`.
2.  **Guide pas à pas de l'installation :**
    Utilisez les flèches et Entrée pour naviguer :
    *   **Keyboard :** US ou FR (selon votre clavier).
    *   **Welcome :** Accept EULA.
    *   **Disk :** Sélectionnez `VirtIO Block Device` (50GB).
    *   **Storage Source (Crucial) :** Il demandera de choisir le type de stockage pour les VMs futures.
        *   Vous aurez le choix entre **EXT (File based)** et **LVM (Block based)**.
        *   *Le choix Pro :* Choisissez **LVM**. C'est le standard pour la performance en "Bare Metal". XCP-ng gérera le disque comme des blocs bruts, pas des fichiers.
    *   **Source :** "Local Media" (votre ISO).
    *   **Password :** Mettez quelque chose de simple (ex: `[mot de passe unique choisi dans l'installateur]`).
    *   **Network :** DHCP (laissez par défaut).

3.  **Fin de l'installation :**
    Une fois la barre à 100%, l'installateur dira **"Installation Complete"**.
    *   Sélectionnez **"Ok"** pour redémarrer.
    *   **ALERTE IMMEDIATE :** Dès que la fenêtre VNC se ferme ou devient noire, retournez vite dans votre terminal et faites **`Ctrl + C`** pour arrêter QEMU.
    *   *(Si vous manquez cette étape, la VM va redémarrer sur le CD d'installation, il faudra alors l'éteindre et passer à l'étape suivante).*

### 4.2 La Commande "Production" (Mode Pro & Background)
Maintenant que l'OS est installé, nous allons lancer la VM en mode "Démon" (Background), pour qu'elle tourne sans bloquer votre terminal.

Nous ajoutons aussi une redirection de port pour **SSH** (Port 2222 local vers Port 22 VM) pour faciliter l'administration.

**Simplification :** Nous utilisons la commande `kvm` (alias de `qemu-system-x86_64 -enable-kvm`).

```bash
# COMMANDE 2 : MODE PRODUCTION (Démonisée)
# -daemonize : Libère le terminal immédiatement
# hostfwd : Web (8080->80) ET SSH (2222->22)

sudo qemu-system-x86_64 \
-name "XCP-ng-Installer" \
-daemonize \
-enable-kvm \
-cpu host \
-m 4096 \
-smp 2 \
-drive file=/data/vms/xcp_ng_disk.qcow2,format=qcow2,if=virtio \
-boot d \
-vnc :6 \
-vga std \
-netdev user,id=net0,hostfwd=tcp::2222-:22,hostfwd=tcp::8080-:80,hostfwd=tcp::4443-:443 \
-device virtio-net-pci,netdev=net0

#  -net nic,model=virtio -net user
```


### 4.3 Gestion du Processus (Arrêt & Vérification)
Puisque la VM tourne en arrière-plan avec `-daemonize`, vous ne pouvez plus faire `Ctrl+C` pour l'arrêter.

**Comment vérifier qu'elle tourne ?**
```bash
# Vérifie si les ports VNC (5905), Web (8080) et SSH (2222) sont ouverts
ss -tln | grep -E '5906|8080|2222|4443'
```

**Comment l'arrêter proprement ?**
Deux méthodes s'offrent à vous :

**Méthode 1 : Via le PID (Précis)**
```bash
# 1. Trouver le PID
pgrep -a kvm
# 2. Tuer le processus
sudo kill <PID>
```

**Méthode 2 : Via le Nom (Rapide)**
Utile si vous n'avez qu'une seule VM avec ce nom.
```bash
# Tue tous les processus contenant "XCP-ng-Server" dans leur commande
sudo pkill -f XCP-ng-Server
```

### 4.4 Validation et Accès (Web, SSH, Console)

#### A. Accès Web : Installation Obligatoire de Xen Orchestra
Attention : Accéder directement à `http://localhost:8080` ne suffit pas pour gérer le serveur. Cette page est statique.
Pour avoir une interface graphique de gestion (**Xen Orchestra**), nous devons l'installer sur notre station (Ubuntu).

Heureusement, un script communautaire existe pour faire cela en une ligne :

```bash
# Installation Automatisée de Xen Orchestra (XO)
# Installation distante retirée : inspectez et épinglez une version de l'installateur avant tout usage.