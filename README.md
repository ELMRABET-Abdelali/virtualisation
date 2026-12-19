# Virtualisation Lab

Guides de laboratoire en français pour Linux, accès distant, stockage, KVM, Xen, LXC, NFS, TrueNAS et K3s.

**Site :** https://virtualisation.vercel.app  
**Dépôt :** https://github.com/ELMRABET-Abdelali/virtualisation

## État du laboratoire

Le 19 décembre 2026, nous avons inspecté en lecture seule la VM Akamai ouverte dans Weblish. Elle exécute Ubuntu 24.04.5 LTS, mais n'expose ni les indicateurs de virtualisation CPU ni `/dev/kvm`. `virsh` et `xe` ne sont pas installés. Lors d'une deuxième session, LXD 5.21.11 et QEMU 8.2.2 ont été installés. Un conteneur Ubuntu a démarré, un secteur de démarrage x86 a été exécuté avec TCG, et une page HTTP temporaire a été vérifiée depuis Chrome. Voir le chapitre 12 pour les commandes et résultats.

**Conséquence :** cette instance ne peut pas actuellement héberger un environnement KVM imbriqué avec accélération matérielle, et ne convient pas à l'installation de Xen comme hyperviseur hôte. Les chapitres concernés sont documentés mais ne sont pas présentés comme testés sur cette VM.

## Parcours

Les 11 supports transmis ont été repris et organisés dans `content/`. Le chapitre 00 consigne les résultats du laboratoire ; le chapitre 12 contient les commandes validées. L'interface offre un menu latéral, une recherche, des ancres par section et un bouton de copie pour les blocs de commandes jugés sûrs.

Les commandes qui peuvent modifier des disques, le réseau, des services sensibles ou transmettre des secrets n'ont pas de bouton de copie. Cela ne remplace pas une revue humaine : ne lancez pas les TP sur un serveur de production.

## Déploiement

Le site est statique et n'utilise aucune dépendance externe au navigateur. Vercel déploie le contenu depuis la branche `main` lorsqu'une connexion Git est active. Chaque guide est un fichier Markdown dans `content/` et son entrée de navigation se trouve dans `content/index.json`.

## Règles de sécurité

- Ne publiez jamais de mots de passe, tokens K3s, clés privées, journaux bruts ou adresses d'administration.
- N'utilisez pas un nom de disque deviné. Vérifiez la cible avec `lsblk`, `findmnt` et `blkid`, puis prenez un snapshot.
- Gardez VNC, RDP et FTP hors de l'Internet public; privilégiez un VPN ou un tunnel SSH.
- Ne désactivez pas l'isolation LXC et n'utilisez pas `no_root_squash` dans un partage NFS.
- Vérifiez les versions et la documentation officielle avant un installateur distant.
