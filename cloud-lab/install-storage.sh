#!/usr/bin/env bash
# VM 2, Debian 12. Use ONLY two new, empty attached block volumes.
set -euo pipefail
[[ $EUID == 0 && $# == 3 ]] || { echo "Usage: sudo bash install-storage.sh /dev/disk/by-id/VOLUME_A /dev/disk/by-id/VOLUME_B COMPUTE_PRIVATE_IP"; exit 1; }
. /etc/os-release
[[ $ID == debian && $VERSION_ID == 12 ]] || { echo 'Use Debian 12'; exit 1; }
cd "$(dirname "$0")"
apt-get update
apt-get install -y python3 mdadm nfs-kernel-server samba openssl
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS
echo "Confirm BOTH are new EMPTY data volumes. Never use the system disk."
read -r -p 'Type CREATE-EMPTY-RAID (or REUSE-RAID for the same existing array): ' answer
if [[ $answer == REUSE-RAID ]]; then [[ -b /dev/md/buildapps ]] || exit 1; elif [[ $answer != CREATE-EMPTY-RAID ]]; then exit 1; fi
BUILDAPPS_AUTOMATED=1 bash scripts/storage.sh "$@"
echo 'Storage ready. SMB username: labshare; password file: /root/.buildapps-smb-password'
echo 'On storage VM: sudo cat /root/.buildapps-smb-password'
