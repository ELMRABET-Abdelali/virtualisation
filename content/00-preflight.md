# Bilan du VM Akamai — prévol réel

## Ce qui a été vérifié

Contrôles en lecture seule effectués dans le Weblish de la machine de laboratoire, le **19 décembre 2026** :

| Contrôle | Résultat observé |
|---|---|
| Système | Ubuntu 24.04.5 LTS |
| Noyau | Linux 6.8.0-155-generic |
| Type de machine | Invité KVM |
| Virtualisation imbriquée | Non exposée : aucun indicateur `vmx`/`svm` détecté |
| Périphérique KVM | `/dev/kvm` absent |
| Libvirt | `virsh` non installé |
| Xen | `xe` non installé |
| Disques | Disque système ext4 et petite partition swap; aucun disque de TP identifié |

Les commandes de diagnostic ont été exécutées via Chrome dans le terminal Weblish. Ce premier prévol n'a modifié aucun paquet. La deuxième session a ensuite installé LXD et QEMU pour effectuer les essais ci-dessous. L'adresse IP et l'identifiant du serveur sont volontairement exclus de ce dépôt public.

## Décision pour cette machine

Cette VM peut servir aux exercices Linux non destructifs. Dans sa configuration actuelle, elle **ne peut pas héberger KVM avec accélération matérielle** : le fait que `systemd-detect-virt` affiche `kvm` décrit l'hyperviseur du fournisseur; cela ne prouve pas que la virtualisation imbriquée est activée.

N'installez pas Xen comme hyperviseur hôte à l'intérieur de cette VM. Pour les TP KVM/Xen/TrueNAS, utilisez une machine physique ou une offre qui expose explicitement la virtualisation imbriquée, puis refaites les contrôles ci-dessous. LXD/LXC a été testé avec succès lors de la deuxième session. K3s reste à vérifier séparément.

## Résultats des essais complémentaires

| Technologie | Résultat du 19 décembre 2026 |
|---|---|
| CPU et RAM | 4 vCPU, 7,8 Gio de RAM ; 74 Gio libres au moment du test |
| Conteneurs Linux | Espaces de noms utilisateur, montage/PID, réseau et UTS : OK |
| LXD | Version 5.21.11 LTS ; conteneur Ubuntu 24.04.5 démarré, état RUNNING |
| QEMU TCG | QEMU 8.2.2 ; démarrage d'un secteur d'amorçage x86, retour 85 attendu |
| KVM matériel | Toujours indisponible |
| HTTP | Page de test sur le port 8080, accessible depuis le serveur et Chrome |
| RAID | Modules RAID disponibles ; aucun ensemble créé |
| NFS | Modules client et serveur présents dans la configuration noyau ; service non installé |
| Xen, TrueNAS, K3s | Pas encore validés sur cette machine |

Consultez le chapitre 12, « TP validés sur Akamai », pour les commandes réellement utilisées, les résultats et les procédures de nettoyage. Le conteneur est isolé sans interface réseau ; le serveur HTTP temporaire expire automatiquement. Il ne s'agit pas d'un tableau de surveillance en temps réel.

## Refaire les contrôles sans modifier l'hôte

```bash
cat /etc/os-release
uname -r
systemd-detect-virt
grep -Eom1 '(vmx|svm)' /proc/cpuinfo || echo 'Aucun indicateur de virtualisation CPU'
if test -c /dev/kvm; then ls -l /dev/kvm; else echo '/dev/kvm absent'; fi
command -v virsh || echo 'virsh non installé'
command -v xe || echo 'xe non installé'
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS
```

## Conditions avant tout TP qui change l'hôte

1. Confirmez l'identité de l'hôte et l'instance ciblée.
2. Vérifiez les volumes avec `lsblk`, `findmnt` et `blkid`; ne devinez jamais un nom comme `/dev/sda`.
3. Prenez un snapshot ou une sauvegarde vérifiée.
4. N'exécutez les commandes disque, réseau, pare-feu ou hyperviseur que sur une machine de test dédiée.
5. Gardez les secrets, tokens et journaux non nettoyés hors de GitHub.
