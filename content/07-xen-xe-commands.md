# TP 07 : Maîtrise de la Ligne de Commande Xen (`xe`)

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


> **Compatibilité avec le VM Akamai actuel :** le prévol ne trouve ni `vmx`/`svm` ni `/dev/kvm`. Ne lancez pas ces étapes KVM/Xen/TrueNAS dans ce VM. Elles demandent un hôte ou une offre compatible avec la virtualisation imbriquée.


## Objectif du TP
Dans le TP précédent, nous avons installé **Xen Orchestra (XO)** pour gérer notre serveur avec une souris. C'est confortable. 
Mais un vrai SysAdmin doit savoir piloter son hyperviseur si l'interface Web est en panne ou pour automatiser des tâches.

XCP-ng (Xen) possède une interface en ligne de commande ultra-puissante : **`xe`** (XenAPI CLI).

Comparaison immédiate :
*   **Libvirt** utilise **`virsh`** (qu'on a vu au TP 06).
*   **Xen** utilise **`xe`**.

Dans ce TP, nous allons créer une VM complète **uniquement en ligne de commande**, depuis notre connexion SSH.

---

## Étape 1 : Connexion au "Cerveau" (Dom0)

Connectons-nous au shell de XCP-ng (le Dom0).
Depuis votre terminal Ubuntu (hôte) :

```bash
# Rappel : Port 2222 redirigé vers le 22 de la VM
ssh root@localhost -p 2222
```
*Mot de passe : Celui défini à l'installation.*

Vous êtes maintenant *dans* l'hyperviseur. Tapons `uname -a` pour voir. Ce n'est pas une Ubuntu classique, c'est du CentOS modifié par XCP-ng.

---

## Étape 2 : Exploration avec `xe`

La commande `xe` fonctionne par **verbe-objet** (ou classe-commande).
Structure : `xe <objet>-<action> param=valeur`

### 2.1 Lister les VMs
```bash
xe vm-list
```
*Vous verrez "Control domain on host..." (C'est le Dom0 lui-même) et peut-être des templates.*

### 2.2 Lister les Réseaux
```bash
xe network-list
```
*Repérez le pont (bridge) associé à `eth0` (souvent `xenbr0`), c'est notre sortie vers Internet.*

### 2.3 Audit du Stockage : La Chasse à l'Espace Perdu

Avant de créer des VMs, il faut de la place.

**A. Vu par Xen (Le SR actuel)**
```bash
xe sr-list params=uuid,name-label,physical-size,free-space,type
```
*Analyse :* Le "Local storage" est petit (souvent <10 Go libres). C'est juste pour le système.

**B. Vu par le Disque (La réalité physique)**
Regardons les partitions réelles avec `lsblk` :
```bash
lsblk
```
*Observation Cruciale :*
1.  Vous voyez `vda3` qui est utilisé (contient le système XCP-ng).
2.  **MAIS !** Vous voyez probablement `vda2` (environ 18G) qui ne semble pas monté ou utilisé. C'est de l'espace perdu !
3.  Et si on ajoutait encore un disque de 50G pour faire un "Méga-Stockage" ?

---

## Étape 3 : L'Extension du Stockage (Mode "Hot Plug")

Simulons l'ajout d'un disque physique de 50 Go dans le serveur pour le combiner avec les 18 Go "perdus".

### 3.1 Sur le Hôte (Ubuntu / Terminal 1)
Ouvrez un nouveau terminal sur votre Ubuntu.

```bash
# 1. Création d'un disque virtuel de 50 Go
sudo qemu-img create -f qcow2 /data/vms/xcp_data_disk.qcow2 50G

# 2. Branchement à chaud (Hot Plug)
sudo virsh attach-disk XCP-ng-Managed /data/vms/xcp_data_disk.qcow2 vdb --targetbus virtio --persistent
```

### 3.2 Retour sur XCP-ng (SSH)
```bash
lsblk
```
*Victoire :* Nous avons maintenant :
*   `vda2` (18G existants, inutilisés).
*   `vdb` (50G nouveaux).

---

## Étape 4 : Architecture LVM "Fusion"

Nous allons utiliser la puissance de **LVM (Logical Volume Manager)** pour fusionner ces deux disques dissemblables (18G + 50G) en un seul espace de stockage énorme (~68 Go).

### 4.1 La Théorie : PV -> VG -> LV -> SR
Pour que Xen puisse utiliser cet espace, il faut empiler les briques :

1.  **PV (Physical Volume)** : On étiquette les disques bruts (`vda2`, `vdb`) pour LVM.
2.  **VG (Volume Group)** : On crée un "Sac Virtuel" qui englobe les deux PVs. C'est la fusion.
3.  **LV (Logical Volume)** : On découpe une part du gâteau (ici, 100%).
4.  **SR (Storage Repository)** : On dit à Xen "Utilise ce LV".

### 4.2 La Pratique (Commandes)

**A. Création des Volumes Physiques (PV)**
```bash
# On initialise la partition perdue ET le nouveau disque
pvcreate /dev/vda2
pvcreate /dev/vdb
```

**B. Création du Groupe Fusionné (VG)**
On crée un groupe nommé `VG_Fusion` contenant nos deux disques.
```bash
vgcreate VG_Fusion /dev/vda2 /dev/vdb
```
*Vérification :* Tapez `vgs`. Vous devriez voir environ **68 Go** de libre ! (18+50).

**C. Création du Volume Logique (LV)**
On prend tout l'espace disponible pour créer notre "Disque SR".
```bash
lvcreate -l 100%FREE -n LV_Data_Full VG_Fusion
```

### 4.3 Création du SR Xen
On connecte enfin Xen à ce disque logique.

```bash
xe sr-create \
    name-label="Stockage_Fusion_68G" \
    type=lvm \
    content-type=user \
    device-config:device=/dev/VG_Fusion/LV_Data_Full
```
*Copiez l'UUID qui s'affiche.* -> `<SR-UUID>`

---

## Étape 5 : Déploiement de la VM sur le Nouveau Stockage

Maintenant, créons notre VM Debian en utilisant ce stockage performant tout neuf.

### 5.1 Trouver le Template
```bash
xe template-list name-label="Debian Bullseye 11" params=uuid --minimal
```

### 5.2 Création de la VM (Ciblage du SR)
C'est ici que ça change. On force l'utilisation de notre nouveau SR via `sr-uuid`.

```bash
# Remplacez <SR-UUID> par celui obtenu à l'étape 4.4
xe vm-install \
    template="Debian Bullseye 11" \
    new-name-label="Debian-LVM-Pro" \
    sr-uuid=<SR-UUID>
```
*Notez le nouvel `<VM-UUID>`.*

### 5.3 Le Réseau (VIF)
Comme tout à l'heure, il faut une carte réseau.
```bash
# Récup UUID Réseau
NO_UUID=$(xe network-list bridge=xenbr0 --minimal)

# Création Interface
xe vif-create vm-uuid=<VM-UUID> network-uuid=$NO_UUID device=0
```

### 5.4 Démarrage
```bash
xe vm-start vm="Debian-LVM-Pro"
```

---

## Étape 6 : Le Parallèle `xe` vs `virsh` (Analyse)

Voici pourquoi nous avons tant insisté sur Libvirt au TP 06. Regardez les similitudes. C'est le même métier, juste un dialecte différent.

| Action | Libvirt (KVM) | XCP-ng (Xen) | Commentaires |
| :--- | :--- | :--- | :--- |
| **Outil** | `virsh` | `xe` | Les deux sont des clients API. |
| **Lister** | `virsh list` | `xe vm-list` | `xe` est plus verbeux par défaut. |
| **Démarrer** | `virsh start <VM>` | `xe vm-start vm=<VM>` | |
| **Arrêter** | `virsh destroy <VM>` | `xe vm-shutdown vm=<VM>` | `force=true` pour destroy. |
| **Stockage**| `virsh vol-create` | `xe sr-create` | Xen distingue clairement le type (LVM/File). |

---

## Conclusion
Vous avez réalisé une opération d'architecture avancée :
1.  **Ajout Physique** (Virtuel) de disque.
2.  **Architecture LVM** (PV -> VG -> LV).
3.  **Intégration Xen** (SR).
4.  **Déploiement VM** sur ce stockage spécifique.

La VM tourne ("Running"), mais elle est vide (pas d'OS). Dans le prochain module, nous utiliserons **Xen Orchestra** pour monter l'ISO d'installation et finir le travail graphiquement.