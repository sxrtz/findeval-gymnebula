#!/usr/bin/env bash
# Panel de administración en app: Nginx en 10.0.99.20:8443 (red de gestión) con certificado de cliente.
# Requisito previo: haber lanzado infra/admin/crear-pki.sh en admin (deja ca.crt, panel.crt y panel.key en ~).
# Uso (en app):  bash ~/gymnebula/infra/app/desplegar-panel.sh
set -euo pipefail
cd "$(dirname "$0")/../.."          # raíz del repositorio

echo "== 1. Nginx =="
sudo apt-get install -y -q nginx

echo "== 2. Certificados =="
sudo mkdir -p /etc/nginx/tls && sudo chmod 700 /etc/nginx/tls
if [ -f ~/panel.key ]; then
  sudo install -m 644 ~/ca.crt    /etc/nginx/tls/ca-gymnebula.crt
  sudo install -m 644 ~/panel.crt /etc/nginx/tls/panel.crt
  sudo install -m 600 ~/panel.key /etc/nginx/tls/panel.key
  shred -u ~/panel.key && rm -f ~/panel.crt ~/ca.crt     # que no queden copias en el home
fi
if ! sudo test -f /etc/nginx/tls/panel.key; then
  echo "Faltan los certificados: lanza antes infra/admin/crear-pki.sh en admin"; exit 1
fi

echo "== 3. Ficheros del panel en /var/www/panel =="
sudo rm -rf /var/www/panel && sudo mkdir -p /var/www/panel
sudo cp -r panel/. /var/www/panel/
sudo chown -R root:root /var/www/panel
sudo find /var/www/panel -type d -exec chmod 755 {} +
sudo find /var/www/panel -type f -exec chmod 644 {} +

echo "== 4. Configuración de Nginx =="
sudo install -m 644 infra/web/gymnebula-proxy.conf /etc/nginx/snippets/gymnebula-proxy.conf
sudo install -m 644 infra/app/nginx-panel.conf      /etc/nginx/sites-available/gymnebula-panel
sudo ln -sf /etc/nginx/sites-available/gymnebula-panel /etc/nginx/sites-enabled/gymnebula-panel
sudo rm -f /etc/nginx/sites-enabled/default
sudo install -D -m 644 infra/comun/nginx-reinicio.conf /etc/systemd/system/nginx.service.d/10-reinicio.conf
sudo systemctl daemon-reload                         # nginx se reinicia solo si muere
sudo nginx -t
sudo systemctl enable nginx
sudo systemctl restart nginx

echo "== 5. Firewall (abre 8443 solo desde admin por gestión) =="
sudo nft -c -f infra/app/nftables.conf
sudo install -m 644 infra/app/nftables.conf /etc/nftables.conf
sudo systemctl restart nftables

sudo ss -ltnp | grep -E 'nginx|node'
