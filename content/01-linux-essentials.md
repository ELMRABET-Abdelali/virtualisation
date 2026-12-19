# TP 01 : Fondamentaux Linux - Scénario "Prise de Poste"

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


## Le Scénario
Vous venez d'être recruté comme **Administrateur Système Junior** chez *WebCorp*. Votre responsable vous donne votre première mission : préparer votre environnement de travail sur le serveur de dev, créer des scripts d'automatisation de base, et analyser les logs d'une application existante.

Ce TP est conçu comme une **histoire** à suivre étape par étape.

---

## Étape 1 : Initialisation du Système (Rôle : Super-Utilisateur)

**Contexte :** Avant de pouvoir travailler, le serveur doit être à jour et votre compte utilisateur doit être créé. Pour cette étape, nous agissons en tant qu'administrateur principal (votre session actuelle).

### 1.1 Mise à jour du "Parc Informatique"
La première règle de sécurité est de garder le système à jour.
```bash
# Met à jour la liste des paquets disponibles
sudo apt update

# Installe les mises à jour
sudo apt upgrade -y

# Installe les outils nécessaires pour votre mission
# Note : Nous installons 'nano' et 'vim' pour avoir le choix de l'éditeur
sudo apt install -y curl nano vim git net-tools
```

### 1.2 Création de votre compte professionnel
Au lieu de travailler en `root` ou avec le compte par défaut, nous allons créer votre compte dédié.
```bash
# Crée l'utilisateur 'junior'
sudo adduser junior

# Vérifie que l'utilisateur a bien un dossier personnel (/home/junior)
ls -ld /home/junior
```

### 1.3 Attribution des droits
Vous aurez besoin de privilèges élevés pour installer des logiciels plus tard.
```bash
# Ajoute 'junior' au groupe 'sudo' (Droits administrateur)
sudo usermod -aG sudo junior
```

---

## Étape 2 : Organisation de l'espace de travail (Rôle : Junior)

**Contexte :** C'est votre premier jour. Vous vous connectez et organisez vos dossiers.

### 2.1 Connexion
Connectez-vous avec votre nouveau compte.
```bash
su - junior
```
*(Entrez le mot de passe défini précédemment)*

### 2.2 Repérage (`pwd`)
Où suis-je dans le système ?
```bash
# Affiche le répertoire courant (Print Working Directory)
pwd
# Résultat attendu : /home/junior
```

### 2.3 Création de l'architecture (`mkdir`, `cd`)
Vous devez organiser vos fichiers proprement.
```bash
# Crée un dossier principal pour vos projets
mkdir WORKSPACE

# Entre dans ce dossier
cd WORKSPACE

# Vérifie la position
pwd
# Résultat : /home/junior/WORKSPACE

# Crée trois sous-dossiers d'un coup pour l'organisation
mkdir scripts logs backup
```

---

## Étape 3 : Création d'outils (Scripting & Permissions)

**Contexte :** Vous devez créer un petit script pour afficher la date et l'heure, afin de vérifier que le serveur est synchronisé.

### 3.1 Choix de l'éditeur de texte
Pour écrire du code, nous avons besoin d'un éditeur. Linux en propose plusieurs :
*   **nano** : Très simple et intuitif. Les raccourcis (sauvegarder, quitter) sont affichés en bas. C'est celui que nous utiliserons.
*   **vim** : Très puissant et rapide, mais demande un apprentissage (modes commande/insertion).
*   **vi** : L'ancêtre, présent sur tous les systèmes UNIX par défaut.

### 3.2 Création du fichier avec Nano
Nous allons créer le fichier directement avec l'éditeur.

```bash
# La commande 'nano' ouvre l'éditeur de texte
# Si le fichier n'existe pas, il sera créé à la sauvegarde
nano scripts/check_time.sh
```

**Action :** Une fois l'écran de l'éditeur ouvert, copiez le contenu suivant :
```bash
#!/bin/bash
echo "Vérification de l'heure système :"
date
```

**Pour sauvegarder et quitter Nano :**
1.  Appuyez sur `Ctrl + O` (Write Out) puis `Entrée` pour confirmer le nom du fichier.
2.  Appuyez sur `Ctrl + X` (Exit) pour fermer l'éditeur.

### 3.3 Vérification du contenu (`cat`)
Êtes-vous sûr que le fichier contient le bon code ?
```bash
# Affiche tout le contenu du fichier
cat scripts/check_time.sh
```

### 3.4 Exécution et Permissions (`chmod`)
Essayons de lancer le script.
```bash
# Tentative d'exécution
# ./ signifie "dans le répertoire courant"
./scripts/check_time.sh
# ERREUR : Permission denied ! (Permission non accordée)
```

**Pourquoi ?** Regardons les droits.
```bash
ls -l scripts/check_time.sh
# Vous verrez surement -rw-rw-r-- (Lecture/Écriture mais pas Exécution 'x')
```

**Correction :** Donnons le droit d'exécution au propriétaire (vous).
```bash
# Ajoute le droit d'eXécution (+x)
chmod +x scripts/check_time.sh

# Vérification
ls -l scripts/check_time.sh
# Le fichier devrait changer de couleur ou afficher -rwxrwxr-x

# Exécution réussie
./scripts/check_time.sh
```

---

## Étape 4 : Analyse de Données (Logs & Recherche)

**Contexte :** Une application a planté. On vous a envoyé un fichier de log brut. Vous devez trouver l'erreur.

### 4.1 Génération des données de test
Créons un fichier de log fictif (simulons un téléchargement ou une copie).
```bash
# Nous générons un faux log avec 100 lignes normales et quelques erreurs
for i in {1..100}; do echo "Info: Opération $i réussie à $(date)" >> logs/app.log; done
echo "CRITICAL_ERROR: Database connection failed" >> logs/app.log
for i in {101..150}; do echo "Info: Opération $i réussie à $(date)" >> logs/app.log; done
```

### 4.2 Inspection rapide (`head`, `tail`)
Le fichier est gros, on ne peut pas tout lire avec `cat`.
```bash
# Voir les 5 premières lignes (Vérifier l'en-tête)
head -n 5 logs/app.log

# Voir les 5 dernières lignes (Vérifier l'état récent)
tail -n 5 logs/app.log
```

### 4.3 Recherche Chirurgicale (`grep`)
Trouvez l'aiguille dans la botte de foin.
```bash
# Cherche le mot "ERROR" dans le fichier
grep "ERROR" logs/app.log
```

---

## Étape 5 : Sauvegarde et Nettoyage (Archivage)

**Contexte :** L'analyse est finie. Il faut archiver les logs pour gagner de la place (compression) et faire un backup de vos scripts importants.

### 5.1 Compression (`gzip`)
Le fichier log prend de la place pour rien. Compressons-le.
```bash
# Vérifie la taille avant
du -h logs/app.log

# Compresse le fichier
gzip logs/app.log

# Vérifie le résultat (le fichier s'appelle maintenant app.log.gz)
ls logs/
du -h logs/app.log.gz
# Notez la réduction de taille !
```

### 5.2 Archivage (`tar`)
Votre manager demande une copie de tout votre dossier de scripts pour l'équipe.
```bash
# Crée une archive compressée (.tar.gz) du dossier scripts
# c = create, v = verbose (affiche les détails), z = gzip (compression), f = file
tar -cvzf backup/mes_scripts.tar.gz scripts/

# Vérifie que l'archive est bien dans backup
ls -l backup/
```

### 5.3 Nettoyage (`rm`)
Le fichier compressé `app.log.gz` ne sert plus, on l'a archivé ailleurs (simulons-le).
```bash
# Supprime le fichier
rm logs/app.log.gz

# Vérifie qu'il a disparu
ls logs/
```

---

## Étape 6 : Bilan de Santé (`df`, `htop`)

**Contexte :** Avant de partir, vérifiez que le serveur se porte bien.

### 6.1 Espace Disque
```bash
# Vérifie l'espace libre sur le système de fichiers
# -h = human readable (Go, Mo)
df -h
```

### 6.2 Processus
```bash
# Y a-t-il des processus zombies ou qui consomment trop de CPU ?
htop
# (Utilisez F10 ou 'q' pour quitter)
```

---

## Validation de la Mission
Si vous avez réussi toutes les étapes sans erreur :
1.  Vous avez un utilisateur `junior` fonctionnel.
2.  Un script `scripts/check_time.sh` exécutable.
3.  Une archive `backup/mes_scripts.tar.gz`.

**Félicitations !** Vous avez survécu à votre premier jour chez WebCorp.