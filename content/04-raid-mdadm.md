# TP 04 : Stockage Avancé - Redondance et Performance avec RAID

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


## Le Scénario
**Mercredi chez WebCorp.**
Votre manager Alice est satisfaite de votre gestion des disques d'hier. Mais aujourd'hui, la base de données client est devenue critique.
*"Si on perd un disque, la boîte coule,"* dit-elle sereinement. *"Je veux que tu mettes en place du RAID. Commence par jouer avec tes disques virtuels (loops) pour comprendre les niveaux 0, 1, 5, 6. Ensuite, je veux une architecture 'Béton Armé' utilisant le vrai disque physique que nous avons reçu."*

**Vos Objectifs :**
1. Comprendre et manipuler `mdadm` (Linux Software RAID).
2. Tester le RAID Linéaire, 1, 5 et 6 sur des disques virtuels.
3. **Le Grand Final :** Créer un **RAID 60 (Stripe of Double Parity)** en combinant vos loops et le vrai disque physique partitionné.

---

## Prérequis
Assurez-vous d'avoir les outils :
```bash
sudo apt update
sudo apt install mdadm gdisk -y
```

Vérifiez vos "disques" (loops) créés au TP précédent :
```bash
lsblk
# Vous devez voir 5 loops (ex: loop0 à loop4 ou loop1 à loop5) de 1024M ou 1G.
```

---

## Étape 1 : Le RAID 0 (Stripe)
*La Performance Pure (mais sans sécurité).*
On répartit les données sur 2 disques ("Striping") pour multiplier la vitesse et la capacité. Si un disque meurt, on perd tout.

**Attention :**
*   Linux est **sensible à la casse** : `/Dev/md0` est incorrect. Écrivez toujours `/dev/md0`.
*   Si le mode `linear` pose problème avec des loops, on utilise le mode `0` (Stripe) qui est plus fiable.

1.  **Préparation (Nettoyage) :**
    C'est crucial pour éviter les conflits.
    ```bash
    # On efface toute trace de RAID précédent
    sudo mdadm --zero-superblock /dev/loop0 /dev/loop1
    ```

2.  **Création :**
    ```bash
    # Remplacez /dev/loop0 et /dev/loop1 par vos propres loops disponibles
    # On utilise le level 0 (Stripe) au lieu de Linear pour une meilleure compatibilité
    sudo mdadm --create /dev/md0 --level=0 --raid-devices=2 /dev/loop0 /dev/loop1
    ```
3.  **Vérification :**
    ```bash
    cat /proc/mdstat
    sudo mdadm --detail /dev/md0
    ```
3.  **Destruction (Pour passer à la suite) :**
    ```bash
    sudo mdadm --stop /dev/md0
    # Nettoyer les traces de RAID sur les disques ("Zero Superblock")
    sudo mdadm --zero-superblock /dev/loop0 /dev/loop1
    ```

---

## Étape 2 : RAID 1 (Miroir)
*La sécurité avant tout.*
Deux disques contiennent exactement la même chose. On perd 50% d'espace.

1.  **Création :**
    ```bash
    sudo mdadm --create /dev/md0 --level=1 --raid-devices=2 /dev/loop0 /dev/loop1
    ```
2.  **Test de Panne :**
    Arrachons un disque à chaud !
    ```bash
    sudo mdadm --manage /dev/md0 --fail /dev/loop0
    cat /proc/mdstat
    # Vous verrez le disque marquer (F)ail
    ```
3.  **Remplacement :**
    ```bash
    sudo mdadm --manage /dev/md0 --remove /dev/loop0
    sudo mdadm --manage /dev/md0 --add /dev/loop0
    # Observez la reconstruction (resync)
    watch cat /proc/mdstat
    ```
4.  **Nettoyage Total :**
    ```bash
    sudo mdadm --stop /dev/md0
    sudo mdadm --zero-superblock /dev/loop0 /dev/loop1
    ```

---

## Étape 3 : RAID 5 & 6 (Parité)
*Le compromis idéal.*

*   **RAID 5 :** Minimum 3 disques. Tolère 1 panne.
*   **RAID 6 :** Minimum 4 disques. Tolère 2 pannes simultanées.

On saute directement au **RAID 6** avec nos 5 loops !

1.  **Création du RAID 6 sur Loops :**
    ```bash
    # On utilise nos 5 loops (0 à 4)
    sudo mdadm --create /dev/md10 --level=6 --raid-devices=5 /dev/loop0 /dev/loop1 /dev/loop2 /dev/loop3 /dev/loop4
    ```
2.  **Observation :**
    ```bash
    watch cat /proc/mdstat
    sudo mdadm --detail /dev/md10
    ```
    *Notez la taille totale. Avec 5 disques de 1Go en RAID 6 (N-2), vous devriez avoir 3Go utilisables.*

Ce RAID `/dev/md10` est notre **première brique**. Gardez-le précieusement !

---

## Étape 4 : Le "Vrai" Disque (`/dev/VERIFIER_DISQUE`)
Alice veut que nous utilisions le disque physique de 100 Go (`sda`) pour doubler la mise.
Nous allons le découper en tranches identiques à nos loops pour créer un **deuxième RAID 6**.

### 4.1 Petit Détour : MBR vs GPT
Avant de faire le setup final, profitez de ce disque vierge pour voir la différence entre MBR et GPT.

1.  **Test MBR (l'ancienne école) :**
    Utilisons `fdisk` (outil standard MBR) pour créer une table.
    ```bash
    sudo fdisk /dev/VERIFIER_DISQUE
    ```
    *   **o** (Créer une nouvelle table DOS/MBR vide)
    *   **n** (Nouvelle part) -> **p** (Primaire) -> Entrée par défaut -> **+500M**
    *   **p** (Print - Notez que le type est "Linux" ou "83")
    *   **w** (Write - Sauvegarder)
    
    *Vérifiez avec `sudo fdisk -l /dev/VERIFIER_DISQUE` : Disklabel type: dos.*

---

### 4.2 La Configuration Finale (GPT)
Le MBR est limité (4 partitions primaires, 2To max). Pour notre serveur moderne, on veut du GPT.
On va utiliser `gdisk` qui va écraser le MBR proprement.

1.  **Passage au GPT et Partitionnement :**
    ```bash
    sudo gdisk /dev/VERIFIER_DISQUE
    ```
    *   Le logiciel va dire : *"MBR present... Converting to GPT"* ou *"GPT not present"*. C'est normal.
    *   **o** (Clean slate : Créer une nouvelle table GPT vide) -> **Y** (Valider)
    
    Créons maintenant nos 5 partitions pour le RAID (comme pour les loops) :
    *   **n** (Part 1) -> Entrée (numéro 1) -> Entrée (secteur début) -> **+1G** -> **fd00**  (Code "Linux RAID")
    *   **n** (Part 2) -> Entrée -> Entrée -> **+1G** -> **fd00**
    *   **n** (Part 3) -> Entrée -> Entrée -> **+1G** -> **fd00**
    *   **n** (Part 4) -> Entrée -> Entrée -> **+1G** -> **fd00**
    *   **n** (Part 5) -> Entrée -> Entrée -> **+1G** -> **fd00**
    *   **p** (Vérifiez la liste : 5 partitions de 1 GiB, code fd00)
    *   **w** (Write - Inscrire sur le disque) -> **Y**

### Dépannage : Partitions invisibles ?
Si `lsblk` ne montre pas vos partitions (`sda1`...`sda5`) juste après, c'est que le noyau n'est pas synchronisé. Cela arrive souvent si le disque était occupé ou si la structure GPT est bancale.

**La Procédure de Sauvetage :**
1.  **Libérer le disque :** Assurez-vous qu'il n'est pas monté (`sudo umount /data`).
2.  **Réparation GPT (Primary Backup) :**
    C'est l'étape experte. Nous allons dire à `gdisk` d'écraser l'en-tête principal corrompu avec la sauvegarde saine située à la fin du disque (**Relocate/Sync backup structures**).
    ```bash
    sudo gdisk /dev/VERIFIER_DISQUE
    ```
    *   **x** (Mode **Expert**)
    *   **e** (Relocate backup data structures to the end of the disk) -> Cela répare la table.
    *   **w** (Write) -> **Y**
3.  **Forcer la relecture :**
    ```bash
    sudo partprobe /dev/VERIFIER_DISQUE
    lsblk
    ```
*Maintenant, vos partitions doivent être là !*

2.  **Création du RAID 6 Physique :**
    Nous créons `/dev/md20` avec ces 5 vraies partitions.
    ```bash
    # Notez que nous utilisons sda1, sda2... pas sda directement !
    sudo mdadm --create /dev/md20 --level=6 --raid-devices=5 /dev/VERIFIER_DISQUE_1 /dev/VERIFIER_DISQUE_2 /dev/VERIFIER_DISQUE_3 /dev/VERIFIER_DISQUE_4 /dev/VERIFIER_DISQUE_5
    ```

**Bilan :**
*   `/dev/md10` : RAID 6 Virtuel (basé sur loops) ~3 Go.
*   `/dev/md20` : RAID 6 Physique (basé sur sda) ~3 Go.

---

## Étape 5 : Le Grand Final - RAID 61 (Mirror of RAID 6)
**Votre réflexion :** *"Attendez, si mes loops (md10) ne redémarrent pas, mon RAID 0 (Stripe) va briser tout le volume car il lui manquera la moitié des données !"*
Alice hoche la tête : *"Exactement. Le RAID 60 c'est bien pour la performance, mais ici, comme tes loops sont volatiles, on veut de la **Sécurité Maximale**."*

Nous allons faire un **RAID 1 (Miroir)** entre votre RAID virtuel (`md10`) et votre RAID physique (`md20`).
*   **Avantage :** Si vous perdez tous vos loops (reboot, erreur...), tout est encore sur le disque physique !
*   **Inconvénient :** On n'additionne pas l'espace. (3 Go + 3 Go = 3 Go utilisables).

1.  **Création du RAID 6+1 :**
    ```bash
    # On assemble md10 et md20 en RAID 1 (Miroir)
    sudo mdadm --create /dev/md61 --level=1 --raid-devices=2 /dev/md10 /dev/md20
    ```
    *Le système va commencer la synchronisation (copie des données de l'un vers l'autre).*

2.  **Formatage et Montage Final :**
    C'est ce volume ultime que nous livrerons au client.
    ```bash
    sudo mkfs.ext4 /dev/md61
    sudo mkdir -p /mnt/secure_storage
    sudo mount /dev/md61 /mnt/secure_storage
    ```

3.  **Vérification :**
    ```bash
    df -h | grep secure
    # Vous devriez avoir environ 3 Go (Protection maximale !)
    watch cat /proc/mdstat
    ```

---

## Étape 6 : Persistance (Configuration)
Contrairement aux partitions simples, le RAID a besoin d'un fichier de config.

1.  **Sauvegarder la config :**
    ```bash
    sudo mdadm --detail --scan | sudo tee -a /etc/mdadm/mdadm.conf
    sudo update-initramfs -u
    ```

2.  **Ajout au fstab (Optionnel mais recommandé) :**
    Récupérez l'UUID de `md61` avec `sudo blkid /dev/md61` et ajoutez-le à `/etc/fstab`.

---

## Nettoyage (Remise à Zéro Totale)
Pour revenir à l'état initial (comme si rien ne s'était passé), suivez cette procédure de destruction complète.

```bash
# 1. Démontage et Arrêt des RAID
sudo umount /mnt/secure_storage
# On stop le miroir final et les sous-groupes
sudo mdadm --stop /dev/md61 /dev/md20 /dev/md10

# 2. Suppression des métadonnées RAID (Le "Tatouage")
# Important pour que les disques ne soient pas reconnus comme RAID plus tard
sudo mdadm --zero-superblock /dev/loop0 /dev/loop1 /dev/loop2 /dev/loop3 /dev/loop4
sudo mdadm --zero-superblock /dev/VERIFIER_DISQUE_1 /dev/VERIFIER_DISQUE_2 /dev/VERIFIER_DISQUE_3 /dev/VERIFIER_DISQUE_4 /dev/VERIFIER_DISQUE_5

# 3. Nettoyage des Loops (Partie Virtuelle)
# On détache les loops (adaptez les numéros si besoin)
sudo losetup -d /dev/loop0 /dev/loop1 /dev/loop2 /dev/loop3 /dev/loop4
# On supprime les fichiers images pour libérer de la place
rm /home/junior/disk*.img

# 4. Nettoyage du Disque Physique (Partie Réelle)
# On efface la table de partition GPT de sda pour le rendre "vierge"
sudo sgdisk --zap-all /dev/VERIFIER_DISQUE
# On force le noyau à relire le disque vide
sudo partprobe /dev/VERIFIER_DISQUE

# 5. Remise en Production de /dev/VERIFIER_DISQUE
# Le disque est "propre". Alice veut qu'il redevienne un espace de stockage simple.
# On le re-formate en EXT4 standard (utilisation normale sans RAID) :
sudo mkfs.ext4 -F /dev/VERIFIER_DISQUE
# On le remonte au point de montage standard /data :
sudo mount /dev/VERIFIER_DISQUE /data

# 6. Vérification
lsblk
# Vous ne devriez plus voir que sda (100G monté sur /data) et vda (système).
# Votre serveur est prêt pour le prochain TP (Virtualisation) !
```