# TP 02 : Accès Distant - Scénario "Ouvrir les Portes"

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


## Le Scénario
**Une semaine plus tard chez WebCorp.**
Votre responsable, Alice, est satisfaite de votre installation initiale. Mais aujourd'hui, elle a une nouvelle demande :
*"L'équipe de développement doit pouvoir travailler sur ce serveur, mais ils ne sont pas tous à l'aise avec la ligne de commande pure. De plus, les comptables utilisent Windows et doivent déposer des fichiers Excel sur le serveur. Déigure-moi tous les accès nécessaires."*

Votre mission : Configurer le serveur pour accepter des connexions de partout, de manière sécurisée et pratique.

---

## Étape 1 : La Porte Standard (SSH & SFTP)

**Concept :** SSH (Secure Shell) est le protocole standard pour administrer un serveur Linux à distance. C'est sécurisé (crypté). SFTP (Secure File Transfer Protocol) utilise ce même canal pour transférer des fichiers. C'est deux outils en un !

### 1.1 Vérification du service
Normalement, Ubuntu Server installe SSH par défaut, mais vérifions-le.

```bash
# Vérifie si le service 'ssh' est actif (running)
sudo systemctl status ssh
```
*Si ce n'est pas installé :* `sudo apt install -y openssh-server`

### 1.2 Test de connexion
Ne restez pas dans la console de votre VM (VirtualBox/VMWare).
1.  Récupérez votre IP : `ip addr show` (Cherchez l'inet, ex: 192.168.1.50)
2.  Ouvrez un terminal sur votre **PC Hôte** (PowerShell ou CMD).
3.  Tapez : `ssh junior@192.168.X.X` (Remplacez par votre IP).
4.  Acceptez l'empreinte (yes) et tapez votre mot de passe.

*Si vous êtes connecté, bravo ! Vous administrez maintenant "à distance".*

---

## Étape 2 : La Porte Windows (RDP avec XRDP)

**Concept :** Vos collègues sur Windows ont l'habitude du "Bureau à Distance" (Remote Desktop). Linux ne parle pas ce langage nativement. Nous allons installer **XRDP** (le traducteur) et **XFCE** (une interface graphique légère) pour que ça fonctionne sans ralentir le serveur.

### 2.1 Installation de l'interface graphique
Un serveur n'a souvent pas d'interface graphique. Installons XFCE, qui est très léger.

```bash
# Met à jour les dépôts
sudo apt update

# Installe XRDP (le serveur RDP)
sudo apt install -y xrdp

# Installe XFCE (l'environnement de bureau) et ses petits outils
# Cela peut prendre quelques minutes
sudo apt install -y xfce4 xfce4-goodies
```

### 2.2 Configuration du lien
Il faut dire à XRDP d'utiliser XFCE quand quelqu'un se connecte.

```bash
# On écrit "xfce4-session" dans le fichier de configuration de session de l'utilisateur
echo "xfce4-session" > ~/.xsession

# On redémarre le service XRDP pour prendre en compte les changements
sudo systemctl restart xrdp
```

### 2.3 Ouverture du Pare-feu (Firewall)
Le port standard RDP est le **3389**. Il faut l'ouvrir.

```bash
# Autorise le trafic sur le port 3389
# Ne pas ouvrir RDP à Internet; VPN ou liste d'adresses source autorisées uniquement.
```

### 2.4 Test Réel
1.  Sur votre Windows, lancez "Connexion Bureau à distance".
2.  Entrez l'IP de votre VM.
3.  Connectez-vous avec `junior` et son mot de passe.
4.  **Succès :** Vous devriez voir un bureau avec une souris !

---

## Étape 3 : L'Accès de Secours (VNC)

**Concept :** Si RDP échoue ou pour des clients non-Windows, VNC (Virtual Network Computing) est le standard "universel". C'est comme TeamViewer mais en version brute.

### 3.1 Installation du serveur
Certaines polices de caractères et le gestionnaire de messages DBus sont nécessaires pour éviter les erreurs d'affichage (écran gris).

```bash
# Met à jour et installe le serveur VNC et les dépendances graphiques
sudo apt update
sudo apt install -y tightvncserver dbus-x11 xfonts-base xfonts-75dpi xfonts-100dpi
```

### 3.2 Première configuration
Lancez-le une fois pour créer les fichiers de config et définir un mot de passe (différent de votre mot de passe système si vous voulez, limité à 8 caractères).

```bash
vncserver
# Entrez un mot de passe (ex: [mot de passe VNC unique])
# Répondez 'n' pour le view-only password
```

### 3.3 Automatisation du démarrage
Pour éviter l'écran gris, nous devons configurer VNC pour qu'il lance XFCE avec DBus correctement.

```bash
# 1. On tue le serveur VNC qu'on vient de lancer (port :1)
vncserver -kill :1

# 2. On backup le fichier de démarrage par défaut
mv ~/.vnc/xstartup ~/.vnc/xstartup.bak

# 3. Création de la nouvelle configuration
# Nous utilisons 'cat' pour écrire tout le bloc d'un coup
cat <<EOF > ~/.vnc/xstartup
#!/bin/sh
unset SESSION_MANAGER
unset DBUS_SESSION_BUS_ADDRESS
[ -x /etc/vnc/xstartup ] && exec /etc/vnc/xstartup
[ -r \$HOME/.Xresources ] && xrdb \$HOME/.Xresources
exec dbus-launch startxfce4 &
EOF

# 4. Attribution des droits d'exécution
chmod +x ~/.vnc/xstartup

# 5. Relancer le serveur
# Note : L'option -interface 0.0.0.0 permet d'écouter toutes les connexions
# Ne pas écouter sur 0.0.0.0; n'exposer VNC qu'à travers un tunnel privé.
```

### 💡 Note de Dépannage
Si vous voyez un écran gris malgré tout, vérifiez les logs : `cat ~/.vnc/*.log`. L'erreur la plus fréquente est l'oubli du paquet `dbus-x11`.

### 3.4 Ouverture du Pare-feu
Le pare-feu bloque par défaut les connexions entrantes non autorisées. VNC utilise le port **5901** pour l'écran numéro 1 (:1).

```bash
# Ouvrir le port 5901 pour VNC
# Ne pas exposer VNC; utiliser un tunnel SSH ou un VPN.
```

---

## Étape 4 : Transfert de fichiers sécurisé

FTP classique transmet les identifiants sans chiffrement. Ne l'ouvrez pas sur Internet. SSH fournit déjà SFTP, qui chiffre la connexion et les transferts.

```bash
# Depuis votre poste, connectez-vous à un compte dédié via SSH
ssh utilisateur@ADRESSE_DU_SERVEUR

# Transférer un fichier avec SFTP
sftp utilisateur@ADRESSE_DU_SERVEUR

# Ou copier un fichier avec SCP
scp ./fichier.txt utilisateur@ADRESSE_DU_SERVEUR:/home/utilisateur/
```

Pour un appareil ancien qui ne prend en charge que FTP, isolez-le sur un réseau privé et choisissez une passerelle sécurisée. N'activez pas un service FTP public.

## Validation de la mission

- SSH fonctionne uniquement pour un compte autorisé.
- SFTP transfère un fichier de test.
- Les règles du pare-feu sont limitées aux adresses sources nécessaires.
- N'ouvrez pas RDP ou VNC à toutes les adresses Internet.
