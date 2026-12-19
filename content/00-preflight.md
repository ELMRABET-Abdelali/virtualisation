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

Les commandes de diagnostic ont été exécutées via Chrome dans le terminal Weblish. **Aucun paquet n'a été installé et aucune configuration n'a été modifiée.** L'adresse IP et l'identifiant du serveur sont volontairement exclus de ce dépôt public.

## Décision pour cette machine

Cette VM peut servir aux exercices Linux non destructifs. Dans sa configuration actuelle, elle **ne peut pas héberger KVM avec accélération matérielle** : le fait que `systemd-detect-virt` affiche `kvm` décrit l'hyperviseur du fournisseur; cela ne prouve pas que la virtualisation imbriquée est activée.

N'installez pas Xen comme hyperviseur hôte à l'intérieur de cette VM. Pour les TP KVM/Xen/TrueNAS, utilisez une machine physique ou une offre qui expose explicitement la virtualisation imbriquée, puis refaites les contrôles ci-dessous. Le support LXC et K3s reste à vérifier séparément.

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
