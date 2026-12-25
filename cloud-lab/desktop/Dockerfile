FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends xfce4 xfce4-terminal xrdp xorgxrdp dbus dbus-x11 xauth sudo ca-certificates && rm -rf /var/lib/apt/lists/*
RUN useradd -m -s /bin/bash student && adduser xrdp ssl-cert && printf 'startxfce4\n' > /home/student/.xsession && chown student:student /home/student/.xsession
COPY start.sh /usr/local/bin/start-desktop
RUN chmod 755 /usr/local/bin/start-desktop
EXPOSE 3389
ENTRYPOINT ["/usr/local/bin/start-desktop"]
