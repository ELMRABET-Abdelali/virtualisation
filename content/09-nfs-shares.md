# TP 09 : Stockage Réseau - NFS entre Conteneurs LXC

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


## Le Scénario
**Vendredi chez WebCorp.**
Alice vous montre un problème concret :
*"Junior, nos trois serveurs applicatifs (node1, node2, node3) ont chacun leurs propres fichiers. Quand un développeur modifie un fichier sur node1, les autres ne le voient pas ! Il faut un espace de stockage partagé accessible par tous."*

Elle dessine un schéma au tableau :
```
            ┌────────────────┐
            │   node1        │
            │   SERVEUR NFS  │
            │   10.0.3.10    │
            │   /srv/partage │  <-- Les données vivent ici
            └───────┬────────┘
                    │ Réseau LXC (lxcbr0)
          ┌─────────┴─────────┐
          │                   │
   ┌──────┴──────┐     ┌─────┴───────┐
   │   node2     │     │   node3     │
   │   CLIENT    │     │   CLIENT    │
   │  10.0.3.20  │     │  10.0.3.30  │
   │  /mnt/nfs   │     │  /mnt/nfs   │
   └─────────────┘     └─────────────┘
```

*"C'est le protocole **NFS (Network File System)**. Un serveur exporte un dossier, et les clients le montent comme si c'était un disque local. Simple et efficace."*

**Vos Objectifs :**
1.  Installer et configurer un serveur NFS sur `node1`.
2.  Monter le partage NFS sur `node2` et `node3`.
3.  Tester le partage de fichiers en temps réel.
4.  Configurer le montage automatique (persistant).

---

## Prérequis

Assurez-vous que vos 3 conteneurs du TP 08 sont opérationnels :

```bash
# Vérification depuis l'hôte Ubuntu
sudo lxc-ls --fancy
```
*Vous devez voir `node1` (10.0.3.10), `node2` (10.0.3.20), `node3` (10.0.3.30) en `RUNNING`.*

Si ce n'est pas le cas, redémarrez-les :
```bash
for i in 1 2 3; do sudo lxc-start -n node$i -d; done
```

---

## Étape 1 : Installation du Serveur NFS (node1)

### 1.1 Connexion au serveur
```bash
# Depuis l'hôte, on entre dans node1
sudo lxc-attach -n node1
```

### 1.2 Installation du paquet serveur
```bash
# Mise à jour et installation du serveur NFS
apt update
apt install -y nfs-kernel-server
```

### 1.3 Vérification du service
```bash
# Le service NFS doit être actif
systemctl status nfs-kernel-server
```
*Si le service ne démarre pas (erreur systemd dans conteneur), pas de panique. Dans un conteneur LXC, il faut parfois démarrer les services manuellement :*
```bash
# Démarrage manuel si nécessaire
/etc/init.d/nfs-kernel-server start
```

---

## Étape 2 : Création et Export du Partage

### 2.1 Création du dossier partagé
Toujours dans `node1` :

```bash
# Création du dossier qui sera partagé
mkdir -p /srv/partage

# Attribution des permissions (lecture/écriture pour tous)
chown nobody:nogroup /srv/partage
sudo chmod 0770 /srv/partage  # exercice isolé; définir des UID/GID dédiés en production

# Création d'un fichier de test pour vérifier plus tard
echo "Bonjour depuis le serveur NFS (node1) !" > /srv/partage/bienvenue.txt
```

### 2.2 Configuration des exports
Le fichier `/etc/exports` définit **quoi** partager et **avec qui**.

```bash
# Édition du fichier d'exports
nano /etc/exports
```

Ajoutez cette ligne :
```text
/srv/partage    10.0.3.0/24(rw,sync,no_subtree_check,root_squash)
```

**Décryptage de chaque option :**

| Option              | Signification                                                            |
| :------------------ | :----------------------------------------------------------------------- |
| `/srv/partage`      | Le dossier qu'on exporte (partage)                                       |
| `10.0.3.0/24`       | Qui peut y accéder : tout le réseau LXC (10.0.3.x)                      |
| `rw`                | Read-Write : Les clients peuvent lire ET écrire                          |
| `sync`              | Les écritures sont confirmées seulement après écriture sur le disque     |
| `no_subtree_check`  | Désactive une vérification coûteuse (performance)                        |
| `root_squash`    | L'utilisateur root du client garde ses droits root sur le partage        |

### 2.3 Application de la configuration
```bash
# Recharger les exports NFS (pas besoin de redémarrer le service !)
exportfs -ra

# Vérification : afficher les exports actifs
exportfs -v
```
*Vous devriez voir : `/srv/partage 10.0.3.0/24(...)`*

```bash
# Sortir du conteneur node1
exit
```

---

## Étape 3 : Configuration des Clients NFS (node2 et node3)

### 3.1 Installation du client NFS sur node2
```bash
# Entrer dans node2
sudo lxc-attach -n node2

# Installation du client NFS
apt update
apt install -y nfs-common

# Création du point de montage
mkdir -p /mnt/nfs
```

### 3.2 Montage du partage
```bash
# Montage du dossier partagé depuis node1
mount -t nfs 10.0.3.10:/srv/partage /mnt/nfs
```

### 3.3 Test immédiat
```bash
# Lire le fichier créé sur le serveur
cat /mnt/nfs/bienvenue.txt
# Résultat attendu : "Bonjour depuis le serveur NFS (node1) !"

# Créer un fichier depuis node2
echo "Fichier créé par node2 !" > /mnt/nfs/depuis_node2.txt

# Vérifier
ls -la /mnt/nfs/
```

```bash
# Sortir de node2
exit
```

### 3.4 Même opération sur node3
```bash
# Entrer dans node3
sudo lxc-attach -n node3

# Installation et montage
apt update
apt install -y nfs-common
mkdir -p /mnt/nfs
mount -t nfs 10.0.3.10:/srv/partage /mnt/nfs

# Vérification : on doit voir les 2 fichiers (bienvenue.txt + depuis_node2.txt)
ls -la /mnt/nfs/
cat /mnt/nfs/bienvenue.txt
cat /mnt/nfs/depuis_node2.txt

# Créer un fichier depuis node3
echo "Fichier créé par node3 !" > /mnt/nfs/depuis_node3.txt

# Sortir
exit
```

---

## Étape 4 : Test de Synchronisation en Temps Réel

Alice : *"Prouve-moi que c'est vraiment du temps réel."*

### 4.1 Le test simultané
Nous allons ouvrir **deux terminaux** pour observer la magie.

**Terminal 1 (Surveillance sur node2) :**
```bash
# Depuis l'hôte, attachez-vous à node2 et surveillez le dossier
sudo lxc-attach -n node2 -- watch ls -la /mnt/nfs/
```

**Terminal 2 (Création sur node1) :**
```bash
# Depuis l'hôte, créez un fichier sur le serveur
sudo lxc-attach -n node1 -- bash -c "echo 'Fichier surprise !' > /srv/partage/surprise.txt"
```

*Retournez dans le Terminal 1 : le fichier `surprise.txt` apparaît immédiatement sur node2 !*

### 4.2 Test de performance basique
```bash
# Depuis node2, mesurons le temps d'écriture
sudo lxc-attach -n node2 -- bash -c "
    time dd if=/dev/zero of=/mnt/nfs/test_perf.bin bs=1M count=100
"
# Vous verrez la vitesse d'écriture réseau
```

---

## Étape 5 : Montage Persistant (Automatique au Démarrage)

Le montage `mount` est temporaire. Si le conteneur redémarre, il faut refaire le `mount` manuellement. Pas acceptable en production !

### 5.1 Configuration fstab sur node2
```bash
sudo lxc-attach -n node2

# Ajout dans /etc/fstab pour un montage automatique
echo "10.0.3.10:/srv/partage   /mnt/nfs   nfs   defaults,_netdev   0   0" >> /etc/fstab

# Test du fstab (sans redémarrer)
umount /mnt/nfs
mount -a

# Vérification
df -h | grep nfs
ls /mnt/nfs/

exit
```

**Explication des options fstab :**

| Option     | Rôle                                                            |
| :--------- | :-------------------------------------------------------------- |
| `defaults` | Options standard (rw, suid, dev, exec, auto, nouser, async)    |
| `_netdev`  | Attend que le réseau soit prêt avant de monter (crucial pour NFS)|

### 5.2 Même opération sur node3
```bash
sudo lxc-attach -n node3

echo "10.0.3.10:/srv/partage   /mnt/nfs   nfs   defaults,_netdev   0   0" >> /etc/fstab
umount /mnt/nfs
mount -a
df -h | grep nfs

exit
```

---

## Étape 6 : Sécurisation et Bonnes Pratiques

### 6.1 Export en Lecture Seule (Optionnel)
Si vous voulez qu'un client ne puisse que **lire** (pas écrire), modifiez `/etc/exports` sur node1 :

```bash
sudo lxc-attach -n node1

# Exemple : node3 en lecture seule, node2 en lecture-écriture
nano /etc/exports
```

```text
/srv/partage    10.0.3.20(rw,sync,no_subtree_check,root_squash)
/srv/partage    10.0.3.30(ro,sync,no_subtree_check,root_squash)
```

```bash
# Appliquer
exportfs -ra
exportfs -v

exit
```

### 6.2 Créer un Deuxième Partage (Répertoire Utilisateur)
Pour des besoins différents, il est courant d'avoir plusieurs exports :

```bash
sudo lxc-attach -n node1

# Un dossier pour les backups (accès restreint)
mkdir -p /srv/backups
chmod 700 /srv/backups

# Ajout au fichier d'exports
echo "/srv/backups    10.0.3.20(rw,sync,no_subtree_check,root_squash)" >> /etc/exports

exportfs -ra
exit
```

---

## Étape 7 : Diagnostic et Dépannage

### 7.1 Commandes de diagnostic utiles

**Sur le serveur (node1) :**
```bash
# Voir les exports actifs
exportfs -v

# Voir les clients actuellement connectés
showmount -e localhost

# Statistiques NFS
nfsstat -s
```

**Sur le client (node2/node3) :**
```bash
# Vérifier qu'on voit le serveur
showmount -e 10.0.3.10

# Voir les montages NFS actifs
mount | grep nfs

# Statistiques client
nfsstat -c
```

### 7.2 Problèmes Fréquents

| Symptôme                          | Cause Probable                      | Solution                                             |
| :-------------------------------- | :---------------------------------- | :--------------------------------------------------- |
| `mount.nfs: Connection timed out` | Pas de connectivité réseau          | `ping 10.0.3.10` depuis le client                    |
| `mount.nfs: access denied`        | IP du client pas dans `/etc/exports`| Vérifier le réseau autorisé dans exports             |
| `Permission denied` sur fichiers  | Problème de droits                  | Vérifier `chmod` et option `root_squash`          |
| Le montage disparaît au reboot    | Pas de ligne dans `/etc/fstab`      | Ajouter l'entrée fstab (Étape 5)                    |

---

## Validation de la Mission

Alice veut des preuves. Exécutez ces vérifications :

```bash
# 1. Le serveur exporte bien le dossier
sudo lxc-attach -n node1 -- exportfs -v

# 2. node2 a le montage NFS actif
sudo lxc-attach -n node2 -- df -h | grep nfs

# 3. node3 a le montage NFS actif
sudo lxc-attach -n node3 -- df -h | grep nfs

# 4. Un fichier créé sur node1 est visible partout
sudo lxc-attach -n node1 -- bash -c "echo 'Test final $(date)' > /srv/partage/validation.txt"
sudo lxc-attach -n node2 -- cat /mnt/nfs/validation.txt
sudo lxc-attach -n node3 -- cat /mnt/nfs/validation.txt
```

*Les 3 dernières commandes doivent afficher le même contenu. Si c'est le cas : mission accomplie !*

---

## Conclusion & Transition

Alice est satisfaite : *"Nos 3 serveurs partagent maintenant un espace commun via NFS. C'est la base de toute infrastructure distribuée en entreprise."*

**Récapitulatif de l'architecture :**
```
Hôte Ubuntu
├── node1 (10.0.3.10) — Serveur NFS — /srv/partage
├── node2 (10.0.3.20) — Client NFS  — monté sur /mnt/nfs
└── node3 (10.0.3.30) — Client NFS  — monté sur /mnt/nfs
```

**Dans le prochain TP (TP 10)**, nous allons découvrir une solution de stockage "clé en main" : **TrueNAS**. Au lieu de configurer NFS à la main comme on vient de le faire, TrueNAS offre une interface Web complète pour gérer le stockage réseau (NFS, SMB, iSCSI...) avec des fonctions avancées (ZFS, snapshots automatiques, réplication). Nous l'installerons comme une machine virtuelle KVM !