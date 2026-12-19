# TP 03 : Gestion du Stockage - Scénario "Disque Plein & Astuces Système"

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


## Le Scénario
**Mardi matin chez WebCorp.**
L'équipe Data Science a rempli le disque système ! Alice, votre manager, vous donne une tâche cruciale :
*"Nous avons besoin d'un nouvel espace de stockage de 1 Go immédiatement pour les logs. Si tu as un disque physique libre, utilise-le. Sinon, débrouille-toi pour simuler un disque avec ce qu'on a !"*

De plus, elle vous prévient : *"Demain on attaque le RAID pour la redondance. Je veux que tu simules un disque physique découpé en plusieurs partitions pour tester cela."*

Votre mission : 
1. Créer un disque virtuel temporaire pour comprendre les bases.
2. Apprendre à partitionner (MBR vs GPT) et formater.
3. **Préparer l'environnement final** : Une simulation avancée avec persistance pour le prochain TP RAID.

---

## Étape 0 : Création du Disque Virtuel (Loopback)

**Contexte :** `vda` est plein. Nous allons utiliser la technique du **Loopback** : créer un fichier vide et dire au noyau Linux de le traiter comme un disque physique.

### 0.1 Création du fichier brut
```bash
# dd : copie bit à bit
# if=/dev/zero : Source vide
# of=disk_temp.img : Notre fichier image
# bs=1M count=1000 : 1000 Mo = 1 Go
dd if=/dev/zero of=disk_temp.img bs=1M count=1000
```

### 0.2 Attachement au système
```bash
# -f : premier loop disponible
# -P : Partscan (scanner les partitions internes)
sudo losetup -fP disk_temp.img

# Vérifions :
losetup -a
# Repérez le device (ex: /dev/loop0)
```
*Dans la suite, on utilisera `/dev/loop0`. Adaptez si nécessaire.*

---

## Étape 1 : Partitionnement MBR (`fdisk`)

**Contexte :** MBR est l'ancien standard (limité à 2 To).

```bash
sudo fdisk /dev/loop0
```
**Actions :**
1. `n` (New) -> `p` (Primary) -> `1` -> Entrée (Début) -> Entrée (Fin).
2. `w` (Write).

**Résultat :** `lsblk` montre `loop0` et `loop0p1`.

---

## Étape 2 : Formatage (`mkfs`) & Montage

**Contexte :** On prépare le système de fichiers EXT4.

```bash
sudo mkfs.ext4 /dev/loop0p1
sudo mkdir -p /mnt/data_science
sudo mount /dev/loop0p1 /mnt/data_science

# Vérification
df -h | grep data_science
```

---

## Étape 3 : Nettoyage & Passage au GPT

Alice veut passer aux choses sérieuses : **GPT** (GUID Partition Table).

```bash
# 1. Démontage
sudo umount /mnt/data_science

# 2. Utilisation de gdisk (GPT fdisk)
sudo gdisk /dev/loop0
```

**Procédure gdisk :**
1. `o` (Create new GPT) -> `Y`.
2. `n` (New) -> Entrée -> Entrée -> Entrée -> Entrée (Linux FS).
3. `w` (Write) -> `Y`.

**Vérification :** `lsblk` montre toujours `loop0p1` mais c'est maintenant une partition GPT.

---

## Étape 4 : Préparation Avancée pour le RAID (Simulation & Persistance)

**Contexte :** Pour le prochain TP, nous devons avoir **5 disques indépendants** et **1 disque découpé en 5 partitions** (simulant une réduction de `vda`). Et tout cela doit survivre au redémarrage !

### 4.1 Nettoyage du test précédent
```bash
sudo losetup -d /dev/loop0
rm disk_temp.img
```

### 4.2 Création des Images Disques (Pour le Futur RAID)
Nous allons créer 5 disques de **1 Go** (`disk1` à `disk5`) qui serviront pour notre prochain TP sur le RAID.

```bash
# Création d'un dossier propre dans votre espace personnel
mkdir -p /home/junior/virtual_lab

# Les 5 disques indépendants (1024 Mo = 1 Go exact)
for i in {1..5}; do
    # Note : Plus besoin de sudo pour écrire chez soi !
    dd if=/dev/zero of=/home/junior/virtual_lab/disk$i.img bs=1M count=1024 status=none
done

# Attachement immédiat
for i in {1..5}; do
    sudo losetup -fP /home/junior/virtual_lab/disk$i.img
done
```

### 4.3 Interface Graphique : GParted
Pour visualiser et manipuler ces disques de manière plus conviviale, nous allons utiliser **GParted**.

1.  **Installation :**
    ```bash
    sudo apt update
    sudo apt install gparted -y
    ```

2.  **Utilisation :**
    *   **Attention :** Par défaut, GParted ignore souvent les périphériques "loop". Pour les voir, il faut donner leurs noms en argument.
    *   Identifiez vos loops : `losetup -a` (disons qu'ils sont de `/dev/loop1` à `/dev/loop5`).
    *   Ouvrez un terminal dans votre interface graphique VNC et lancez :
        ```bash
        # Remplacez par vos vrais loops si différents
        sudo gparted /dev/loop1 /dev/loop2 /dev/loop3 /dev/loop4 /dev/loop5
        ```
    *   Maintenant, vous pouvez les sélectionner dans la liste déroulante en haut à droite !

---

## Validation
Tapez `lsblk` dans votre terminal.
Vous devez voir apparaître vos 5 nouveaux "disques" (loops) d'environ **1 Go** chacun (souvent affichés `1000M` ou `1024M`).

*Note : Ces périphériques loop sont temporaires. Si vous redémarrez la VM, ils disparaîtront et il faudra relancer les commandes de l'étape 4.2 pour les recréer.*

---

## Étape 5 : Bonus - Gestion d'un Vrai Volume Physique
**Situation :** L'hébergeur Cloud (ou l'hyperviseur) vient d'ajouter un vrai disque de 100 Go (`/dev/VERIFIER_DISQUE`) à votre serveur pour répondre aux besoins futurs.

En faisant `lsblk`, vous voyez :
```text
sda       8:0    0  100G  0 disk /mnt/volume_fra1_01
```
*Le disque est là, mais il a été monté automatiquement par le système Cloud à un endroit bizarre.*

**Votre mission :** Le récupérer proprement pour en faire un espace de stockage officiel `/data`.

### 5.1 Nettoyage
Le disque est pré-formaté et pré-monté. On "casse" tout pour refaire propre.
```bash
# 1. Démonter le volume automatique
sudo umount /dev/VERIFIER_DISQUE

# (Si la commande échoue car "target is busy", assurez-vous de ne pas être dans le dossier !)
```

### 5.2 Formatage Standard
On repart de zéro en formatant tout le disque en **EXT4**.
```bash
# -F : Force (car c'est un disque entier)
sudo mkfs.ext4 -F /dev/VERIFIER_DISQUE
```

### 5.3 Montage Définitif & Persistant
C'est la méthode pro pour qu'un disque reste monté tout le temps, même après reboot.

1.  **Créer le dossier :**
    ```bash
    sudo mkdir -p /data
    ```

2.  **Configurer `/etc/fstab` (Le fichier de config des disques) :**
    On n'utilise jamais le nom `/dev/VERIFIER_DISQUE` (qui peut changer), mais l'**UUID** (l'empreinte digitale unique du disque).
    ```bash
    # Récupérer l'UUID
    sudo blkid /dev/VERIFIER_DISQUE
    # Copiez la valeur (ex: UUID="a1b2c3d4-...")
    
    # Editer fstab
    sudo nano /etc/fstab
    ```
    Ajoutez cette ligne à la fin du fichier :
    ```text
    UUID=votre-uuid-copié  /data  ext4  defaults  0  2
    ```

3.  **Tester sans redémarrer :**
    ```bash
    # "mount -a" relit tout le fstab. Si ça ne crie pas, c'est gagné !
    sudo mount -a
    
    # Vérification finale
    df -h | grep data
    ```



**Tout est prêt pour le RAID !**