#!/usr/bin/env bash
set -euo pipefail
# Run on a NEW dedicated Debian storage VM only. No OMV on this baseline.
[[ $EUID == 0 ]] || { echo 'Run with sudo'; exit 1; }
[[ $# == 3 ]] || { echo "Usage: $0 /dev/disk/by-id/VOLUME_A /dev/disk/by-id/VOLUME_B COMPUTE_PRIVATE_IP"; exit 1; }
a=$1; b=$2; ip=$3
python3 -c 'import ipaddress,sys; a=ipaddress.IPv4Address(sys.argv[1]); assert a.is_private and not a.is_loopback and not a.is_link_local' "$ip"
[[ $a == /dev/disk/by-id/* && $b == /dev/disk/by-id/* && -b $a && -b $b && $(readlink -f "$a") != $(readlink -f "$b") ]] || { echo 'Require two distinct stable block device paths'; exit 1; }
# Reuse only the exact intended array. Never reformat an existing filesystem.
raid=/dev/md/buildapps
if [[ -b $raid ]]; then
  actual=$(basename "$(readlink -f "$raid")")
  [[ $(cat "/sys/class/block/$actual/md/level") == raid1 ]]
  expected=$(printf '%s\n' "$(basename "$(readlink -f "$a")")" "$(basename "$(readlink -f "$b")")" | sort)
  members=$(ls -1 "/sys/class/block/$actual/slaves" | sort)
  [[ "$expected" == "$members" ]] || { echo 'Existing RAID members differ; stop'; exit 1; }
  [[ $(blkid -s TYPE -o value "$raid") == ext4 && $(blkid -s LABEL -o value "$raid") == buildapps-raid ]] || { echo 'Existing RAID filesystem differs; stop'; exit 1; }
  echo 'Verified existing RAID1 filesystem; preserving data'
else
  [[ ! -e /dev/md0 && ! -e /dev/md127 ]] || { echo 'Unexpected existing RAID detected; stop and inspect'; exit 1; }
  for d in "$a" "$b"; do
    [[ $(lsblk -dnro TYPE "$d") == disk ]]
    [[ $(lsblk -nrpo NAME "$d" | wc -l) == 1 ]]
    [[ -z $(lsblk -dnro MOUNTPOINTS "$d") ]]
    [[ -z $(wipefs -n --noheadings -o TYPE "$d") ]]
    [[ -z $(ls -A "/sys/class/block/$(basename "$(readlink -f "$d")")/holders") ]]
  done
  [[ $(blockdev --getsize64 "$a") == $(blockdev --getsize64 "$b") ]]
  lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS "$a" "$b"
  echo 'WARNING: Creates and formats a new RAID1. Verify both are NEW Akamai volumes, not OS disks.'
  if [[ ${BUILDAPPS_AUTOMATED:-0} != 1 ]]; then
    read -r -p 'Type CREATE-EMPTY-RAID to continue: ' answer
    [[ $answer == CREATE-EMPTY-RAID ]]
  fi
  grep -q ' /srv/buildapps ' /etc/fstab && { echo 'Existing fstab entry, inspect manually'; exit 1; }
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y mdadm nfs-kernel-server samba openssl
  mdadm --create "$raid" --run --level=1 --raid-devices=2 "$a" "$b" --name=buildapps
  udevadm settle
  mkfs.ext4 -L buildapps-raid "$raid"
fi
mkdir -p /srv/buildapps
uuid=$(blkid -s UUID -o value "$raid")
[[ -n $uuid ]]
entry="UUID=$uuid /srv/buildapps ext4 defaults 0 2"
if grep -q ' /srv/buildapps ' /etc/fstab; then
  grep -Fxq "$entry" /etc/fstab || { echo 'Conflicting fstab entry'; exit 1; }
else
  printf '%s\n' "$entry" >> /etc/fstab
fi
raid_uuid=$(mdadm --detail --export "$raid" | sed -n 's/^MD_UUID=//p')
[[ -n $raid_uuid ]]
if ! grep -Fq "UUID=$raid_uuid" /etc/mdadm/mdadm.conf; then
  printf 'ARRAY /dev/md/buildapps UUID=%s\n' "$raid_uuid" >> /etc/mdadm/mdadm.conf
fi
update-initramfs -u
mountpoint -q /srv/buildapps || mount /srv/buildapps
[[ $(findmnt -n -o UUID /srv/buildapps) == "$uuid" ]]
mkdir -p /srv/buildapps/{documents,app-data,backups}
# Single trusted lab: web UID=33; sample app UID=1000.
chown 33:33 /srv/buildapps/documents
chmod 0770 /srv/buildapps/documents
chown 1000:1000 /srv/buildapps/app-data
chmod 0770 /srv/buildapps/app-data
chmod 0700 /srv/buildapps/backups
mkdir -p /etc/exports.d
printf '/srv/buildapps/documents %s(rw,sync,no_subtree_check,root_squash)\n/srv/buildapps/app-data %s(rw,sync,no_subtree_check,root_squash)\n' "$ip" "$ip" > /etc/exports.d/buildapps.exports
# Samba uses an explicit lab login, mapped to the shared documents owner.
id labshare >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin labshare
if [[ ${BUILDAPPS_AUTOMATED:-0} == 1 ]]; then
  umask 077
  [[ -f /root/.buildapps-smb-password ]] || openssl rand -hex 24 > /root/.buildapps-smb-password
  { cat /root/.buildapps-smb-password; cat /root/.buildapps-smb-password; } | smbpasswd -s -a labshare
else
  smbpasswd -a labshare
fi
if ! grep -Fxq '[documents]' /etc/samba/smb.conf; then
  cp -an /etc/samba/smb.conf /etc/samba/smb.conf.before-buildapps
  cat >> /etc/samba/smb.conf <<'SMB'

[documents]
  path = /srv/buildapps/documents
  browseable = yes
  read only = no
  guest ok = no
  valid users = labshare
  force user = www-data
  force group = www-data
  create mask = 0660
  directory mask = 0770
SMB
fi
for s in smbd nfs-server; do
  mkdir -p "/etc/systemd/system/$s.service.d"
  printf '[Unit]\nRequiresMountsFor=/srv/buildapps\n' > "/etc/systemd/system/$s.service.d/buildapps-mount.conf"
done
systemctl daemon-reload
testparm -s
exportfs -ra
systemctl enable --now nfs-server smbd
systemctl restart nfs-server smbd
cat /proc/mdstat
df -h /srv/buildapps
