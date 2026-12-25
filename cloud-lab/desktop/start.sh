#!/bin/sh
set -eu
test -s /run/lab-desktop-password
printf 'student:%s\n' "$(cat /run/lab-desktop-password)" | chpasswd
mkdir -p /run/xrdp /run/dbus
rm -f /run/xrdp/*.pid /run/dbus/pid
dbus-uuidgen --ensure
dbus-daemon --system --fork
[ -f /home/student/.xsession ] || printf 'startxfce4\n' > /home/student/.xsession
chown student:student /home/student/.xsession
xrdp-sesman
exec xrdp --nodaemon
