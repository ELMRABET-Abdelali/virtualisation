# TP 11 : Orchestration de Conteneurs - Kubernetes (K3s) sur LXC

> **État de validation :** notes remaniées depuis les supports fournis. Les étapes de ce support ne sont pas toutes validées sur la VM Akamai. Voir le chapitre 12 pour les essais réellement exécutés. Utilisez un environnement de laboratoire, vérifiez chaque cible et prévoyez une restauration avant toute modification.


## Le Scénario
**Dernière semaine chez WebCorp.**
Alice vous convoque pour le dernier grand défi de votre période d'essai.
*"Junior, tu as maîtrisé Linux, le stockage, la virtualisation, les conteneurs et le NFS. Il reste un dernier sommet : l'**orchestration**. Notre équipe de développement veut déployer des applications en conteneurs Docker, mais les gérer une par une c'est l'enfer. On a besoin de **Kubernetes**."*

Vous blêmissez : *"Kubernetes, c'est pas le truc ultra-complexe avec 47 composants ?"*

Alice sourit : *"C'est pour ça qu'on va utiliser **K3s** — une distribution Kubernetes ultra-légère créée par Rancher Labs. Elle est conçue exactement pour des environnements comme le nôtre : peu de ressources, installation en 30 secondes, et 100% compatible avec l'API Kubernetes standard."*

**Vos Objectifs :**
1.  Comprendre l'architecture Kubernetes (Master/Worker).
2.  Installer K3s sur nos conteneurs LXC existants.
3.  Déployer une première application.
4.  Comprendre les concepts de base : Pod, Deployment, Service.

---

## Théorie : Kubernetes en 5 Minutes

### C'est quoi Kubernetes ?
Un **orchestrateur** de conteneurs applicatifs (Docker). Il décide automatiquement :
*   **Où** lancer vos applications (quel serveur).
*   **Combien** d'instances lancer (scaling).
*   **Quoi faire** si une instance plante (redémarrage auto).

### L'Architecture
```
        ┌─────────────────────────────┐
        │       MASTER (node1)        │
        │       10.0.3.10             │
        │  ┌───────────────────────┐  │
        │  │ API Server            │  │
        │  │ Scheduler             │  │
        │  │ Controller Manager    │  │
        │  │ etcd (Base de données)│  │
        │  └───────────────────────┘  │
        └──────────┬──────────────────┘
                   │ kubectl / API
          ┌────────┴────────┐
          │                 │
  ┌───────┴───────┐  ┌─────┴─────────┐
  │ WORKER (node2)│  │ WORKER (node3)│
  │  10.0.3.20    │  │  10.0.3.30    │
  │  ┌─────────┐  │  │  ┌─────────┐  │
  │  │ kubelet │  │  │  │ kubelet │  │
  │  │ Pods... │  │  │  │ Pods... │  │
  │  └─────────┘  │  │  └─────────┘  │
  └───────────────┘  └───────────────┘
```

| Composant           | Rôle                                                     |
| :------------------ | :------------------------------------------------------- |
| **Master (Server)**  | Le cerveau. Prend les décisions, stocke l'état du cluster. |
| **Worker (Agent)**   | Les bras. Exécute les conteneurs (Pods).                  |
| **kubectl**          | L'outil CLI pour parler au Master.                        |
| **Pod**              | La plus petite unité. Contient 1+ conteneur(s) Docker.    |
| **Deployment**       | Gère le nombre de Pods et les mises à jour.               |
| **Service**          | Expose un Deployment sur le réseau (IP fixe + Port).      |

### Pourquoi K3s et pas K8s ?

| Critère           | Kubernetes (K8s)            | K3s                                    |
| :---------------- | :-------------------------- | :------------------------------------- |
| **Taille**        | ~1 Go de binaires           | ~60 Mo (un seul binaire)               |
| **RAM minimum**   | 2 Go par nœud               | 512 Mo par nœud                        |
| **Installation**  | kubeadm, plusieurs étapes   | Une seule commande (curl + sh)         |
| **Base de données** | etcd (lourd)              | SQLite par défaut (léger)              |
| **Compatibilité** | API Kubernetes 100%         | API Kubernetes 100%                    |
| **Idéal pour**    | Production massive          | Edge, IoT, Labs, Apprentissage         |

---

## Prérequis

### Vérification des conteneurs LXC
```bash
# Vos 3 conteneurs doivent tourner
sudo lxc-ls --fancy
```
*Vous devez voir `node1` (10.0.3.10), `node2` (10.0.3.20), `node3` (10.0.3.30) en `RUNNING`.*

### Configuration LXC nécessaire

Les notes d'origine proposaient `unconfined` et l'autorisation de tous les périphériques. Ces réglages réduisent fortement l'isolation du conteneur et ne sont pas publiés comme commandes prêtes à copier.

Pour ce TP, préférez trois VM Linux dédiées. Si vous choisissez LXC, partez de la documentation officielle correspondant à votre version, accordez uniquement les capacités indispensables et gardez les nœuds isolés. La prise en charge n'a pas été testée sur le VM Akamai.

### Activation des modules noyau sur l'hôte

K3s a besoin de certains modules réseau activés **sur l'hôte Ubuntu** :

```bash
# Charger les modules nécessaires
sudo modprobe br_netfilter
sudo modprobe overlay

# Rendre permanent
sudo bash -c "cat > /etc/modules-load.d/k8s.conf << EOF
br_netfilter
overlay
EOF"

# Paramètres sysctl nécessaires
sudo bash -c "cat > /etc/sysctl.d/k8s.conf << EOF
net.bridge.bridge-nf-call-iptables = 1
net.bridge.bridge-nf-call-ip6tables = 1
net.ipv4.ip_forward = 1
EOF"

sudo sysctl --system
```

---

## Étape 1 : Installation du Master (node1)

### 1.1 Connexion au node1
```bash
sudo lxc-attach -n node1
```

### 1.2 Installation de K3s (Server/Master)
Utilisez la procédure officielle adaptée à votre version, sur des nœuds compatibles. Les commandes qui transmettent directement un installateur distant au shell ont été retirées de ce guide.

```bash
# Installation du serveur K3s
# --write-kubeconfig-mode 600 : Garde le kubeconfig lisible uniquement par root
# --disable traefik : Désactive le load balancer par défaut (simplifie le lab)
# --node-ip : Force l'IP annoncée (notre IP statique LXC)
# Installation distante retirée : inspectez et épinglez une version de l'installateur avant tout usage.
```

*L'installation prend environ 30 secondes. K3s télécharge tout ce dont il a besoin.*

### 1.3 Vérification
```bash
# Vérifier que le service tourne
systemctl status k3s

# Tester kubectl (installé automatiquement avec K3s)
kubectl get nodes
```

*Vous devriez voir :*
```text
NAME    STATUS   ROLES                  AGE   VERSION
node1   Ready    control-plane,master   30s   v1.xx.x+k3s1
```

### 1.4 Récupérer le Token d'Inscription
Les Workers ont besoin d'un **token** pour rejoindre le cluster. Ce token est stocké sur le Master.

```bash
# Afficher le token
# Le token est un secret : ne pas l'afficher dans un support, un journal ou GitHub.
```
*Traitez ce token comme un secret et transmettez-le uniquement par un canal privé temporaire. Ne le mettez jamais dans GitHub.*

```bash
# Sortir du conteneur
exit
```

---

## Étape 2 : Installation des Workers (node2 et node3)

### 2.1 Installation du Worker sur node2
```bash
sudo lxc-attach -n node2

# Installation de K3s en mode Agent (Worker)
# K3S_URL : L'adresse du Master
# K3S_TOKEN : Le token copié à l'étape précédente
# Installation distante retirée : inspectez et épinglez une version de l'installateur avant tout usage.

# Vérification du service
systemctl status k3s-agent

exit
```

### 2.2 Installation du Worker sur node3
```bash
sudo lxc-attach -n node3

# Installation distante retirée : inspectez et épinglez une version de l'installateur avant tout usage.

systemctl status k3s-agent

exit
```

### 2.3 Vérification du Cluster
Retournons sur le Master pour voir tous les nœuds :

```bash
sudo lxc-attach -n node1

kubectl get nodes
```

*Résultat attendu :*
```text
NAME    STATUS   ROLES                  AGE     VERSION
node1   Ready    control-plane,master   5m      v1.xx.x+k3s1
node2   Ready    <none>                 2m      v1.xx.x+k3s1
node3   Ready    <none>                 1m      v1.xx.x+k3s1
```

*3 nœuds en `Ready` = Cluster fonctionnel !*

---

## Étape 3 : Premier Déploiement (Nginx)

Alice : *"Le cluster est prêt. Déploie-moi un serveur web pour prouver que ça marche."*

### 3.1 Création d'un Deployment
Toujours depuis `node1` (le Master) :

```bash
# Créer un déploiement Nginx avec 2 répliques
kubectl create deployment web-server --image=nginx --replicas=2
```

### 3.2 Vérification du déploiement
```bash
# Voir le déploiement
kubectl get deployments

# Voir les Pods (les conteneurs créés)
kubectl get pods -o wide
```

*Vous verrez 2 pods Nginx répartis sur node2 et node3 :*
```text
NAME                          READY   STATUS    NODE
web-server-xxx-abc            1/1     Running   node2
web-server-xxx-def            1/1     Running   node3
```

*La magie : Kubernetes a automatiquement décidé où placer chaque pod !*

### 3.3 Exposer le Service
Les Pods ont des IPs internes éphémères. Pour accéder à Nginx de manière stable, on crée un **Service**.

```bash
# Expose le déploiement sur le port 80 via un NodePort
kubectl expose deployment web-server --type=NodePort --port=80
```

### 3.4 Trouver le Port Externe
```bash
# Voir le service créé
kubectl get services
```

*Résultat :*
```text
NAME         TYPE       CLUSTER-IP     EXTERNAL-IP   PORT(S)        AGE
web-server   NodePort   10.43.x.x      <none>        80:3xxxx/TCP   10s
```

*Le port `3xxxx` (ex: 31234) est le port accessible depuis l'extérieur.*

### 3.5 Test d'Accès
```bash
# Depuis le Master (node1), accédez au service
curl http://10.0.3.10:3xxxx
# Remplacez 3xxxx par le NodePort affiché

# Ou via l'IP d'un Worker
curl http://10.0.3.20:3xxxx
```

*Vous devriez voir la page d'accueil HTML de Nginx !*

```bash
# Depuis l'hôte Ubuntu aussi :
curl http://10.0.3.10:3xxxx
```

---

## Étape 4 : Scaling et Auto-Réparation

### 4.1 Le Scaling (Mise à l'Échelle)
Alice : *"La charge augmente. Passe de 2 à 5 instances."*

```bash
# Augmenter le nombre de répliques
kubectl scale deployment web-server --replicas=5

# Observer la création des nouveaux pods
kubectl get pods -o wide
```

*5 pods tournent maintenant, répartis intelligemment sur node2 et node3.*

### 4.2 L'Auto-Réparation (Self-Healing)
Le vrai pouvoir de Kubernetes : si un pod meurt, il est automatiquement recréé.

```bash
# Supprimons un pod de force
kubectl delete pod web-server-xxx-abc
# (Remplacez par le nom d'un de vos pods)

# Observez immédiatement
kubectl get pods -o wide
```

*Un nouveau pod apparaît en quelques secondes pour remplacer celui qu'on a tué. Kubernetes maintient toujours 5 répliques !*

### 4.3 Réduire la Charge
```bash
# Redescendre à 2 répliques
kubectl scale deployment web-server --replicas=2
kubectl get pods -o wide
```

---

## Étape 5 : Déploiement avec Fichier YAML (La Méthode Pro)

Les commandes `kubectl create` sont bien pour tester. En production, on utilise des fichiers YAML déclaratifs.

### 5.1 Création du Manifeste
```bash
# Créer un fichier de déploiement
cat <<'EOF' > /root/app-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: mon-app
  labels:
    app: mon-app
spec:
  replicas: 3
  selector:
    matchLabels:
      app: mon-app
  template:
    metadata:
      labels:
        app: mon-app
    spec:
      containers:
      - name: mon-app
        image: nginx:alpine
        ports:
        - containerPort: 80
        resources:
          limits:
            memory: "128Mi"
            cpu: "250m"
---
apiVersion: v1
kind: Service
metadata:
  name: mon-app-service
spec:
  type: NodePort
  selector:
    app: mon-app
  ports:
  - port: 80
    targetPort: 80
    nodePort: 30080
EOF
```

### 5.2 Appliquer le Manifeste
```bash
# Déployer tout le fichier
kubectl apply -f /root/app-deployment.yaml

# Vérification
kubectl get deployments
kubectl get services
kubectl get pods -o wide
```

### 5.3 Test
```bash
# Accès direct via le NodePort fixe (30080)
curl http://10.0.3.10:30080
```

*C'est la méthode "Infrastructure as Code" : tout est versionnable dans Git !*

---

## Étape 6 : Commandes Kubectl Essentielles

Voici le référentiel de commandes à connaître :

| Action                        | Commande                                           |
| :---------------------------- | :------------------------------------------------- |
| **Voir les nœuds**            | `kubectl get nodes`                                |
| **Voir les pods**             | `kubectl get pods -o wide`                         |
| **Voir les déploiements**     | `kubectl get deployments`                          |
| **Voir les services**         | `kubectl get services`                             |
| **Voir tout**                 | `kubectl get all`                                  |
| **Détails d'un pod**          | `kubectl describe pod <nom>`                       |
| **Logs d'un pod**             | `kubectl logs <nom-du-pod>`                        |
| **Shell dans un pod**         | `kubectl exec -it <nom-du-pod> -- /bin/sh`         |
| **Supprimer un déploiement**  | `kubectl delete deployment <nom>`                  |
| **Appliquer un YAML**         | `kubectl apply -f fichier.yaml`                    |
| **Supprimer via YAML**        | `kubectl delete -f fichier.yaml`                   |
| **Scaling**                   | `kubectl scale deployment <nom> --replicas=N`      |

---

## Étape 7 : Nettoyage et Désinstallation (Optionnel)

Si vous devez repartir de zéro :

### Sur les Workers (node2, node3)
```bash
# Désinstallation de l'agent K3s
/usr/local/bin/k3s-agent-uninstall.sh
```

### Sur le Master (node1)
```bash
# Désinstallation du serveur K3s (supprime tout !)
/usr/local/bin/k3s-uninstall.sh
```

---

## Validation de la Mission

Pour valider ce dernier TP, Alice veut voir :

```bash
# Depuis node1 (Master)
sudo lxc-attach -n node1

# 1. Le cluster est sain (3 nodes Ready)
kubectl get nodes

# 2. Des pods tournent sur les Workers
kubectl get pods -o wide

# 3. Un service est accessible
# Installation distante retirée : inspectez et épinglez une version de l'installateur avant tout usage.