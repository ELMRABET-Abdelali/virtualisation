# TP 08 : Conteneurisation Légère - LXC sur Ubuntu

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


## Variante LXD testée sur Ubuntu 24.04

Le conteneur lab-tp a été créé avec LXD 5.21.11, qui utilise LXC. Attention : les commandes LXD (lxc launch, lxc exec) diffèrent des commandes LXC classiques (lxc-create, lxc-attach). Voir le chapitre 12 pour le parcours LXD testé sans réseau.

## Le Scénario
**Jeudi matin chez WebCorp.**
Après avoir maîtrisé la virtualisation lourde (KVM, Xen), Alice arrive avec un café et un sourire.
*"Junior, les VMs c'est bien, mais c'est lourd. Chaque VM a son propre noyau, sa RAM dédiée, son disque... Pour héberger 3 petits services (un serveur NFS, deux clients), on ne va pas créer 3 VMs de 4 Go de RAM chacune !"*

Elle pose un schéma sur le bureau :
*"La solution : les **Conteneurs Linux (LXC)**. C'est comme un appartement dans un immeuble. Chaque conteneur a son propre espace (réseau, fichiers, utilisateurs), mais ils partagent tous le même noyau Linux. Résultat : démarrage instantané, quasi zéro overhead."*

**Vos Objectifs :**
1.  Installer LXC sur votre hôte Ubuntu.
2.  Comprendre la différence entre VM et Conteneur.
3.  Créer, gérer et configurer **3 conteneurs** (qui serviront pour les TPs suivants : NFS et Kubernetes).
4.  Maîtriser le réseau entre conteneurs.

---

## Théorie : VM vs Conteneur

Avant de plonger dans la pratique, comprenons la différence fondamentale.

| Critère           | VM (KVM/Xen)                          | Conteneur (LXC)                       |
| :---------------- | :------------------------------------ | :------------------------------------- |
| **Noyau**         | Chaque VM a son propre noyau          | Partage le noyau de l'hôte            |
| **Démarrage**     | ~30 secondes                          | ~2 secondes                            |
| **RAM**           | Réservée (ex: 4 Go bloqués)          | Partagée (utilise ce qu'il faut)       |
| **Isolation**     | Totale (hyperviseur)                  | Forte (namespaces + cgroups)           |
| **Cas d'usage**   | OS différent, sécurité maximale       | Services légers, microservices         |
| **Analogie**      | Maison individuelle                   | Appartement dans un immeuble           |

*LXC = **L**inu**x** **C**ontainers. C'est la technologie native du noyau Linux (pas besoin de Docker ici).*

---

## Étape 1 : Installation de LXC

### 1.1 Installation des paquets
Sur votre hôte Ubuntu :

```bash
# Mise à jour du système
sudo apt update

# Installation de LXC et des outils associés
sudo apt install -y lxc lxc-utils lxc-templates bridge-utils
```

### 1.2 Vérification de l'installation
LXC a besoin que certaines fonctionnalités du noyau soient activées (cgroups, namespaces...).

```bash
# Vérifie que tout est au vert
sudo lxc-checkconfig
```
*Vous devriez voir une série de lignes "enabled". Si quelque chose est manquant, c'est rarement bloquant sur Ubuntu récent.*

### 1.3 Le Réseau par Défaut
LXC crée automatiquement un pont réseau (`lxcbr0`) qui fonctionne comme un switch virtuel pour vos conteneurs.

```bash
# Vérifie l'existence du pont
ip addr show lxcbr0
```
*Vous verrez une adresse comme `10.0.3.1/24`. Chaque conteneur recevra une IP dans cette plage (10.0.3.x).*

---

## Étape 2 : Création du Premier Conteneur

Alice : *"Commençons par un conteneur de test pour comprendre le fonctionnement."*

### 2.1 Téléchargement et Création
La commande `lxc-create` télécharge une image minimale d'un OS et crée le conteneur.

```bash
# Crée un conteneur nommé "test-ct" basé sur Ubuntu
# -t download : Utilise le template de téléchargement
# -- : Sépare les options de lxc-create des options du template
sudo lxc-create -n test-ct -t download -- \
    --dist ubuntu \
    --release jammy \
    --arch amd64
```

*Le téléchargement peut prendre quelques minutes. C'est comme un `apt install` mais pour un OS complet miniature.*

### 2.2 Démarrage
```bash
# Démarre le conteneur en arrière-plan (-d = daemon)
sudo lxc-start -n test-ct -d

# Vérifie qu'il tourne
sudo lxc-ls --fancy
```
*Vous verrez le conteneur en `RUNNING` avec une IP attribuée (ex: `10.0.3.100`).*

### 2.3 Entrer dans le Conteneur
C'est comme faire un SSH, mais sans réseau. On "s'attache" directement au processus.

```bash
# Ouvre un shell dans le conteneur
sudo lxc-attach -n test-ct
```

*Vous êtes maintenant **à l'intérieur** du conteneur. Le prompt change.*

```bash
# Vérifions que c'est bien un environnement isolé
hostname
# Résultat : test-ct

cat /etc/os-release
# Résultat : Ubuntu Jammy (même si votre hôte est une autre version !)

# Regardons les processus : il n'y en a presque pas !
ps aux
# Comparez avec un "ps aux" sur l'hôte (des centaines de processus)

# Sortir du conteneur
exit
```

### 2.4 Cycle de Vie Complet
Voici les commandes essentielles pour gérer un conteneur :

```bash
# Arrêter proprement
sudo lxc-stop -n test-ct

# Vérifier l'état
sudo lxc-info -n test-ct

# Redémarrer
sudo lxc-start -n test-ct -d

# Détruire (suppression définitive)
sudo lxc-stop -n test-ct
sudo lxc-destroy -n test-ct
```

---

## Étape 3 : Création des 3 Conteneurs de Production

Alice : *"Le test est concluant. Maintenant, crée-moi 3 conteneurs pour notre infrastructure : un serveur NFS et deux clients. On les réutilisera aussi pour Kubernetes plus tard."*

### 3.1 Création en Série
Nous allons créer 3 conteneurs Ubuntu nommés `node1`, `node2` et `node3`.

```bash
# Création des 3 conteneurs
for i in 1 2 3; do
    echo "=== Création de node$i ==="
    sudo lxc-create -n node$i -t download -- \
        --dist ubuntu \
        --release jammy \
        --arch amd64
done
```

### 3.2 Démarrage de tous les conteneurs
```bash
# Démarrage en série
for i in 1 2 3; do
    sudo lxc-start -n node$i -d
done

# Vérification
sudo lxc-ls --fancy
```

*Vous devriez voir :*
```text
NAME   STATE   AUTOSTART  GROUPS  IPV4        IPV6
node1  RUNNING 0          -       10.0.3.x    -
node2  RUNNING 0          -       10.0.3.y    -
node3  RUNNING 0          -       10.0.3.z    -
```

### 3.3 Configuration du Démarrage Automatique
Pour que les conteneurs démarrent tout seuls en cas de reboot du serveur :

```bash
# Active l'autostart pour chaque conteneur
for i in 1 2 3; do
    echo "lxc.start.auto = 1" | sudo tee -a /var/lib/lxc/node$i/config
done
```

---

## Étape 4 : Configuration Réseau et Connectivité

### 4.1 Vérification de la Connectivité Inter-Conteneurs
Les conteneurs sont tous sur le même pont (`lxcbr0`). Ils peuvent se parler directement.

```bash
# Depuis l'hôte, notons les IPs
sudo lxc-ls --fancy

# Entrons dans node1 et testons la connectivité
sudo lxc-attach -n node1

# Depuis node1, pingons node2 et node3
ping -c 2 10.0.3.y    # IP de node2
ping -c 2 10.0.3.z    # IP de node3

exit
```

### 4.2 Attribution d'IPs Statiques
Pour nos futurs TPs (NFS, K8s), il est crucial que les IPs ne changent pas.

Nous allons configurer des IPs fixes pour chaque conteneur :

**Pour node1 (futur serveur NFS) — 10.0.3.10 :**
```bash
# Éditer la config du conteneur
sudo nano /var/lib/lxc/node1/config
```
Ajoutez ou modifiez les lignes réseau à la fin :
```text
# Configuration Réseau Statique
lxc.net.0.ipv4.address = 10.0.3.10/24
lxc.net.0.ipv4.gateway = 10.0.3.1
```

**Pour node2 (client NFS / Worker K8s) — 10.0.3.20 :**
```bash
sudo nano /var/lib/lxc/node2/config
```
```text
lxc.net.0.ipv4.address = 10.0.3.20/24
lxc.net.0.ipv4.gateway = 10.0.3.1
```

**Pour node3 (client NFS / Worker K8s) — 10.0.3.30 :**
```bash
sudo nano /var/lib/lxc/node3/config
```
```text
lxc.net.0.ipv4.address = 10.0.3.30/24
lxc.net.0.ipv4.gateway = 10.0.3.1
```

### 4.3 Redémarrage et Vérification
```bash
# Redémarrage de tous les conteneurs pour appliquer la config
for i in 1 2 3; do
    sudo lxc-stop -n node$i
    sudo lxc-start -n node$i -d
done

# Vérification des IPs
sudo lxc-ls --fancy
```

*Chaque conteneur devrait maintenant avoir son IP fixe.*

---

## Étape 5 : Préparation des Conteneurs (Outils de Base)

Alice : *"Avant de passer au NFS, installe les outils de base dans chaque conteneur."*

### 5.1 Mise à jour et outils essentiels
Nous allons exécuter les mêmes commandes dans chaque conteneur grâce à `lxc-attach`.

```bash
# Installation des outils de base dans chaque conteneur
for i in 1 2 3; do
    echo "=== Configuration de node$i ==="
    sudo lxc-attach -n node$i -- bash -c "
        apt update && 
        apt install -y nano curl wget net-tools iputils-ping sudo
    "
done
```

### 5.2 Création d'un utilisateur dans chaque conteneur
```bash
# Ajout de l'utilisateur 'junior' dans chaque conteneur
for i in 1 2 3; do
    sudo lxc-attach -n node$i -- bash -c "
        # Création de l'utilisateur (mot de passe unique à définir hors du dépôt)
        useradd -m -s /bin/bash junior
        # Définissez un mot de passe unique dans un terminal interactif; ne l'écrivez pas ici.
        usermod -aG sudo junior
    "
done
```

---

## Étape 6 : Commandes de Référence Rapide

Voici un récapitulatif de toutes les commandes LXC essentielles :

| Action                    | Commande                                      |
| :------------------------ | :--------------------------------------------- |
| **Créer**                 | `sudo lxc-create -n <nom> -t download -- ...`  |
| **Démarrer**              | `sudo lxc-start -n <nom> -d`                   |
| **Arrêter**               | `sudo lxc-stop -n <nom>`                        |
| **Entrer (Shell)**        | `sudo lxc-attach -n <nom>`                      |
| **Lister**                | `sudo lxc-ls --fancy`                            |
| **Info détaillée**        | `sudo lxc-info -n <nom>`                         |
| **Détruire**              | `sudo lxc-destroy -n <nom>`                      |
| **Snapshot**              | `sudo lxc-snapshot -n <nom>`                     |
| **Restaurer Snapshot**    | `sudo lxc-snapshot -n <nom> -r snap0`            |
| **Cloner**                | `sudo lxc-copy -n <source> -N <nouveau_nom>`    |
| **Config réseau**         | `sudo nano /var/lib/lxc/<nom>/config`            |

---

## Étape 7 : Snapshots (Sauvegarde Instantanée)

Avant de modifier nos conteneurs dans les prochains TPs, faisons un snapshot de chacun.

```bash
# Arrêt propre des conteneurs avant le snapshot
for i in 1 2 3; do
    sudo lxc-stop -n node$i
done

# Création des snapshots
for i in 1 2 3; do
    echo "=== Snapshot de node$i ==="
    sudo lxc-snapshot -n node$i
done

# Lister les snapshots
for i in 1 2 3; do
    echo "--- Snapshots de node$i ---"
    sudo lxc-snapshot -n node$i -L
done

# Redémarrage
for i in 1 2 3; do
    sudo lxc-start -n node$i -d
done
```

*En cas de problème dans un TP futur, vous pourrez restaurer avec :*
```bash
sudo lxc-snapshot -n node1 -r snap0
```

---

## Validation de la Mission

Pour valider ce TP, vérifiez les points suivants :

```bash
# 1. Les 3 conteneurs tournent
sudo lxc-ls --fancy
# Résultat attendu : node1 (10.0.3.10), node2 (10.0.3.20), node3 (10.0.3.30) en RUNNING

# 2. Connectivité inter-conteneurs
sudo lxc-attach -n node1 -- ping -c 1 10.0.3.20
sudo lxc-attach -n node1 -- ping -c 1 10.0.3.30

# 3. Accès internet depuis les conteneurs
sudo lxc-attach -n node1 -- ping -c 1 8.8.8.8
```

---

## Conclusion & Transition

Alice hoche la tête : *"Trois conteneurs démarrés en quelques secondes, avec des IPs fixes et des snapshots de sécurité. Essaie de faire ça avec des VMs KVM..."*

Vous avez maintenant une infrastructure légère et agile :
*   **node1** (10.0.3.10) : Futur serveur NFS.
*   **node2** (10.0.3.20) : Futur client NFS + Worker Kubernetes.
*   **node3** (10.0.3.30) : Futur client NFS + Worker Kubernetes.

**Dans le prochain TP (TP 09)**, nous allons transformer `node1` en **serveur NFS** et configurer `node2`/`node3` comme clients pour partager du stockage réseau entre conteneurs — exactement comme en entreprise !