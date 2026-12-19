# TP 06 : Orchestration & Gestion avec Libvirt

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


> **Compatibilité avec le VM Akamai actuel :** le prévol ne trouve ni `vmx`/`svm` ni `/dev/kvm`. Ne lancez pas ces étapes KVM/Xen/TrueNAS dans ce VM. Elles demandent un hôte ou une offre compatible avec la virtualisation imbriquée.


## Objectif du TP
Jusqu'à présent, nous avons piloté QEMU "à la main" (comme des mécaniciens sur un moteur nu). C'est puissant, mais pénible au quotidien (pas d'autostart, lignes de commande complexes).

Ici, nous passons à l'étage supérieur : **Libvirt**.
C'est le standard industriel pour gérer la virtualisation sous Linux. Il fournit une couche d'abstraction stable et des outils d'administration puissants (`virsh`, `virt-manager`).

Nous allons :
1.  Installer la stack Libvirt.
2.  **Importer** notre VM XCP-ng (créée au TP 05) dans Libvirt (sans perdre de données !).
3.  Configurer le démarrage automatique.
4.  Activer la "Nested Virtualization" proprement via XML.

---

## Étape 1 : Installation de l'Outillage

Alice : *"Fini le bricolage. On installe les outils de production."*

Sur votre station de travail (l'hôte Ubuntu) :

```bash
# Installe le démon (service), les utilitaires clients, et les pilotes QEMU
sudo apt update
sudo apt install -y libvirt-daemon-system libvirt-clients bridge-utils virtinst virt-manager
```

### Vérification du Service
Libvirt tourne comme un service background (`libvirtd`).

```bash
# Vérifier le statut
systemctl status libvirtd

# (Optionnel) Ajout de votre utilisateur au groupe libvirt pour éviter les "sudo" constants
sudo usermod -aG libvirt $USER
# NOTE : Il faut se déconnecter/reconnecter pour que le groupe s'applique.
# Pour ce TP, si ça bloque, utilisez sudo.
```

---

## Étape 2 : L'Importation "Intelligente"

Bob : *"On doit tout réinstaller ?"*
Alice : *"Jamais de la vie. On a un disque QCOW2 valide, on va juste créer une 'coquille' Libvirt autour."*

Nous allons utiliser `virt-install` avec l'option `--import`. Cela créé la définition de la VM sans écraser le disque existant.

### 2.1 Pré-requis Vital : Arrêt de l'ancienne VM
**Attention :** Le disque `xcp_ng_disk.qcow2` est probablement encore utilisé par votre processus `kvm` manuel du TP précédent.
Si vous essayez de l'importer maintenant, Libvirt va échouer (verrouillage) ou corrompre les données.

Il faut libérer le disque :

```bash
# 1. Vérifier si l'ancien processus tourne (celui du TP 05)
pgrep -a kvm

# 2. Le tuer impitoyablement (par son nom)
sudo pkill -f XCP-ng-Server

# 3. Vérification de sécurité (ne doit rien retourner)
pgrep -a kvm
```

### 2.2 La Commande d'Import
Voici la commande pour importer notre VM existante dans Libvirt.

**Note sur le Réseau :** Contrairement à la commande `kvm` précédente où nous devions mapper manuellement chaque port (`hostfwd=tcp::2222-:22`, etc.), Libvirt utilise un "Switch Virtuel" (NAT). La VM aura sa propre adresse IP (ex: `192.168.122.x`), ce qui est beaucoup plus propre.

```bash
# COMMANDE À LANCER
sudo virt-install \
--name XCP-ng-Managed \
--memory 4096 \
--vcpus 2 \
--disk path=/data/vms/xcp_ng_disk.qcow2,format=qcow2,bus=virtio \
--import \
--os-variant generic \
--network user,model=virtio \
--graphics vnc,listen=0.0.0.0,port=5909 \
--noautoconsole 
```

#### Commande d'import pour la machine d'oracle :

```bash
# COMMANDE À LANCER
sudo virt-install \
  --name OracleDB \
  --memory 4096 \
  --vcpus 2 \
  --disk path=/data/vms/oracle23ai.qcow2,format=qcow2,bus=virtio \
  --import \
  --os-variant generic \
  --network network=default \
  --graphics vnc,listen=0.0.0.0,port=5909 \
  --noautoconsole
```

### 2.3 Explication Détaillée des Paramètres
Il est important de comprendre ce que chaque ligne fait :

*   `--name XCP-ng-Managed` : Le nom officiel dans Libvirt (celui qu'on utilisera pour les commandes start/stop).
*   `--disk ... --import` : La partie magique. On dit "Prends ce fichier QCOW2 existant, ne le formate surtout pas, et utilise-le".
*   `--network network=default` : Connecte la VM au switch virtuel NAT par défaut (virbr0). Elle aura sa propre IP.
*   `--graphics vnc...` : Configure l'écran virtuel sur le port 5905, accessible depuis toutes les interfaces (0.0.0.0).
*   `--noautoconsole` : **CRUCIAL**. Cela dit à la commande : "Lance la VM en arrière-plan et rends-moi la main tout de suite". Sans cela, le terminal essaierait d'ouvrir un viewer graphique.

### 2.4 Que se passe-t-il après "Entrée" ?
Une fois la commande lancée, **il ne se passe rien de visible**. Le terminal vous rend la main :
`Starting install... Domain creation completed.`

**Où est ma VM ?**
C'est ici que la séparation des rôles intervient :
*   `virt-install` : Sert uniquement à la **Création/Importation** (Architecte). Une fois fait, on ne l'utilise plus.
*   `virsh` : Sert au **Pilotage** (Pilote). C'est lui qu'on utilise pour voir, démarrer, arrêter.

Pour vérifier que la création a fonctionné, passez immédiatement à l'étape suivante.

### Analyse : Différence QEMU vs Libvirt
Pourquoi cette commande semble-t-elle plus simple que notre précédente commande `kvm -daemonize` ?

| Fonction        | Commande QEMU (Précédent)                                                                | Commande Libvirt (Actuel)                                                                                                                     |
| :-------------- | :--------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| **Philosophie** | **Manuelle (Bricolage)**. On construit le moteur pièces par pièces.                      | **Orchestrée (Pro)**. On déclare une configuration gérée par le démon `libvirtd`.                                                             |
| **Réseau**      | `-net user,hostfwd=...` <br> On doit percer des trous manuellement (2222->22, 8080->80). | `--network network=default` <br> La VM est branchée sur un switch virtuel (`virbr0`). Elle obtient une **vraie IP** et accède au net via NAT. |
| **Accès**       | `localhost:2222`                                                                         | `192.168.122.x:22` (Plus standard).                                                                                                           |
| **Gestion**     | PID manuel, pas d'autostart.                                                             | Service système, Autostart, XML persistant.                                                                                                   |

*En résumé : Nous passons d'une "Redirection de Port" (User Mode) à un véritable "Réseau Privé Virtuel" (NAT).*

---

## Étape 3 : Gestion Quotidienne avec `virsh`

Alice : *"Bienvenue dans le cockpit."*

`virsh` (**Vir**tual **Sh**ell) est votre couteau suisse.

### 3.1 Lister les VMs
```bash
# Lister les VMs actives
sudo virsh list

# Lister TOUTES les VMs (même éteintes)
sudo virsh list --all
```
*Devriez voir : `XCP-ng-Managed ... running`.*

### 3.2 Arrêter / Démarrer
```bash
# Arrêt propre (envoi signal ACPI poweroff)
sudo virsh shutdown XCP-ng-Managed

# Arrêt brutal (comme débrancher la prise - si ça plante)
sudo virsh shutdown XCP-ng-Managed  # arrêt gracieux; destroy coupe brutalement l'alimentation

#enlever
sudo virsh undefine XCP-ng-Managed

# Démarrage
sudo virsh start XCP-ng-Managed
```

### 3.3 L'Autostart (Le Graal)
Pour que la VM démarre toute seule si le serveur physique reboot :

```bash
sudo virsh autostart XCP-ng-Managed
```

---

## Étape 4 : Le Défi de la Nested Virtualization (XML)

Bob : *"Attends Alice, j'ai essayé de créer une VM DANS mon XCP-ng, et ça rame ou ça plante."*

C'est normal. Par défaut, Libvirt d'émule un CPU générique pour la stabilité ("QEMU Virtual CPU"). Pour que XCP-ng (qui est un hyperviseur) fonctionne bien, il a besoin de voir les instructions de virtualisation (VMX/SVM) du **vrai** CPU physique.

Il faut modifier le "Cerveau" XML de la VM.

### 4.1 Éditer la Configuration
```bash
# Ouvre l'éditeur XML de la VM
sudo virsh edit XCP-ng-Managed
```
*Cela ouvre `vi` ou `nano` avec la config de la VM.*

### 4.2 La Modification CPU
Cherchez la section `<cpu mode='...' ...>`.
Remplacez TOUT le bloc `<cpu>` par ceci :

```xml
  <cpu mode='host-passthrough' check='none'>
    <topology sockets='1' dies='1' cores='2' threads='1'/>
  </cpu>
```

*   `host-passthrough` : C'est la clé. Cela dit à QEMU de "passer" toutes les fonctionnalités du CPU hôte (y compris VMX) directement à la VM sans filtrage.

Sauvegardez et quittez.

### 4.3 Appliquer
Le changement XML nécessite un redémarrage complet de la VM (Arrêt + Start, pas juste reboot).

```bash
sudo virsh shutdown XCP-ng-Managed  # arrêt gracieux; destroy coupe brutalement l'alimentation
sudo virsh start XCP-ng-Managed
```

Si la VM démarre, félicitations : Vous avez un environnement de Cloud Computing (XCP-ng) entièrement fonctionnel, imbriqué, et géré automatiquement !

---

## Conclusion

Alice sourit : *"Voilà. Tu as maintenant une infrastructure résiliente qui redémarre seule. Tu es prêt pour héberger n'importe quoi."*

Prochaine étape : Explorer l'interface graphique **Xen Orchestra** (la vraie interface de XCP-ng) pour créer nos premières "vraies" VMs d'entreprise.