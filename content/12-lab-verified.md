# TP validés sur Akamai

Ces essais ont été exécutés sur l'hôte Ubuntu 24.04.5 le 19 décembre 2026 via Weblish. Ils sont distincts des procédures historiques encore à valider.

## 1. Diagnostic de virtualisation

Sur l'hôte :

```bash
systemd-detect-virt
grep -Ec 'vmx|svm' /proc/cpuinfo
test -c /dev/kvm && echo KVM-present || echo KVM-absent
nproc
free -h
df -h /
```

**Résultat observé :** kvm (hyperviseur extérieur), 0 indicateur CPU, KVM-absent, 4 vCPU, 7,8 Gio RAM et environ 74 Gio disponibles.

## 2. Isolation des processus et conteneurs

```bash
unshare --user --map-root-user true && echo userns:OK
unshare --mount --pid --fork true && echo mount-pid:OK
unshare --net true && echo netns:OK
unshare --uts --fork sh -c 'hostname lab-tp; test $(hostname) = lab-tp' && echo UTS:OK
```

**Résultat observé :** les quatre tests ont réussi. Le changement de nom est limité à l'espace UTS temporaire.

## 3. LXD : créer un véritable conteneur Ubuntu

Sur Ubuntu, le premier appel à lxc --version a automatiquement installé le snap officiel LXD 5.21.11. Sur un hôte neuf, l'installation peut également être effectuée explicitement avec le paquet snap officiel. Les commandes ci-dessous ont été exécutées avec les droits root.

```bash
snap list lxd
lxc storage list
lxc network list
lxc list
```

Si le pool et l'instance de test n'existent pas, créer un nouveau pool dédié. Ne réutilisez pas un nom déjà pris. Dans ce TP, aucun réseau n'était configuré dans le profil default.

```bash
lxc storage create lab-tp dir
lxc launch ubuntu:24.04 lab-tp -s lab-tp
```

```bash
lxc exec lab-tp -- sh -c 'cat /etc/os-release | head -n1; id; hostname; systemd-detect-virt'
lxc list lab-tp
```

**Résultat observé :** Ubuntu 24.04.5, hostname lab-tp, type lxc, état RUNNING, aucune IPv4/IPv6 attachée. Le conteneur a été laissé en fonctionnement pour les prochains exercices.

Pour arrêter puis supprimer uniquement les ressources créées pour cet exercice, après avoir confirmé leurs noms et sauvegardé tout travail utile :

```bash
lxc stop lab-tp
lxc delete lab-tp
lxc storage delete lab-tp
```

## 4. QEMU : émulation logicielle TCG

KVM matériel est indisponible ; QEMU TCG fonctionne sans KVM. Le test suivant exécute un petit secteur d'amorçage x86, sans disque physique, réseau ni système invité complet.

Préparer le paquet officiel sur un hôte de laboratoire. La simulation sur Akamai annonçait 20 nouveaux paquets, 0 mise à jour et 0 suppression ; la liste des paquets avant installation a été conservée pour un retour en arrière.

```bash
apt-get update
apt-get -s install --no-install-recommends qemu-system-x86
```

Après revue de la simulation :

```bash
dpkg-query -W -f='${binary:Package}\n' > /root/virtlab-packages-before-qemu.txt
apt-get install -y --no-install-recommends qemu-system-x86
```

Exécuter le test isolé :

```bash
f=$(mktemp /tmp/virtlab-boot.XXXXXX)
python3 -c 'import sys; b=bytes.fromhex("baf400b02aeef4"); open(sys.argv[1],"wb").write((b+b"\0"*(510-len(b))+bytes.fromhex("55aa")).ljust(1474560,b"\0"))' "$f"
qemu-system-x86_64 --version | head -n1
timeout 20 qemu-system-x86_64 -machine pc,accel=tcg -m 64 -display none -serial none -monitor none -net none -device isa-debug-exit,iobase=0xf4,iosize=0x04 -drive file="$f",format=raw,if=floppy -boot a
r=$?
echo "TCG-EXIT:$r"
rm "$f"
test "$r" = 85 && echo TCG-BOOT-OK
```

**Résultat observé :** QEMU 8.2.2, TCG-EXIT:85, TCG-BOOT-OK. Le fichier temporaire est supprimé. Ce test confirme l'exécution d'instructions invitées ; un OS complet et ses performances restent à tester.

Pour revenir en arrière, consultez les paquets installés dans /var/log/apt/history.log et comparez avec la liste conservée. Simulez la suppression avant toute désinstallation.

## 5. HTTP : vérifier l'accès depuis un navigateur

Le test public était limité à une page HTML neutre servie par un processus non privilégié pendant 180 secondes. Aucun pare-feu n'a été ouvert ni modifié.

```bash
d=$(mktemp -d /tmp/virtlab-http.XXXXXX)
chmod 755 "$d"
printf '<!doctype html><title>Virtualisation Lab</title><h1>HTTP test OK</h1><p>Akamai Ubuntu lab</p>' > "$d/index.html"
timeout 180 runuser -u nobody -- python3 -m http.server 8080 --bind 0.0.0.0 --directory "$d" >/tmp/virtlab-http-test.log 2>&1 &
```

```bash
curl -fsS http://127.0.0.1:8080/
ss -lntp
```

**Résultat observé :** curl a retourné la page, et Chrome a affiché « HTTP test OK » en accédant à l'adresse publique du serveur sur le port 8080. L'adresse réelle n'est pas enregistrée ici. Pour reproduire, ouvrir http://ADRESSE_DU_SERVEUR:8080 pendant les trois minutes du test.

Pour un service d'administration, utiliser plutôt une liaison locale et un tunnel SSH :

```bash
ssh -L 8080:127.0.0.1:8080 utilisateur@ADRESSE_DU_SERVEUR
```

Après expiration du serveur temporaire, supprimer le fichier de démonstration et son dossier exact si souhaité. Ne pas exposer un répertoire personnel ou une interface d'administration sans authentification.

## 6. Suite des travaux

- RAID : vérifier les disques et réaliser un TP sur des volumes de laboratoire identifiés.
- NFS : configurer un réseau privé et tester serveur et clients.
- K3s : tester sur des nœuds compatibles, sans désactiver les protections des conteneurs.
- Xen et TrueNAS accélérés : choisir un hôte avec virtualisation imbriquée réellement disponible.
