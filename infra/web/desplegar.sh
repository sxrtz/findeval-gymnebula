#!/usr/bin/env bash
# Despliegue de la capa web: Nginx (estáticos + proxy /api) con HTTPS y bastionado.
# Uso (en web, desde la copia del fork):  bash ~/gymnebula/infra/web/desplegar.sh
# Es idempotente: se puede volver a lanzar para actualizar front o configuración.
set -euo pipefail
cd "$(dirname "$0")/../.."          # raíz del repositorio

echo "== 1. Nginx =="
sudo apt-get update -q
sudo apt-get install -y -q nginx

echo "== 2. Certificado TLS del laboratorio (autofirmado, solo si no existe) =="
sudo mkdir -p /etc/nginx/tls && sudo chmod 700 /etc/nginx/tls
if [ ! -f /etc/nginx/tls/gymnebula.crt ]; then
  sudo openssl req -x509 -newkey rsa:3072 -nodes -days 365 \
    -keyout /etc/nginx/tls/gymnebula.key -out /etc/nginx/tls/gymnebula.crt \
    -subj "/CN=gymnebula.lab" -addext "subjectAltName=IP:192.168.50.10,DNS:gymnebula.lab"
  sudo chmod 600 /etc/nginx/tls/gymnebula.key
fi

echo "== 3. Front estático en /var/www/gymnebula (de root, solo lectura para Nginx) =="
sudo rm -rf /var/www/gymnebula && sudo mkdir -p /var/www/gymnebula
sudo cp -r web/. /var/www/gymnebula/
sudo chown -R root:root /var/www/gymnebula
sudo find /var/www/gymnebula -type d -exec chmod 755 {} +
sudo find /var/www/gymnebula -type f -exec chmod 644 {} +

echo "== 4. Configuración de Nginx =="
sudo install -m 644 infra/web/nginx-global.conf   /etc/nginx/conf.d/gymnebula-global.conf
sudo install -m 644 infra/web/gymnebula-proxy.conf /etc/nginx/snippets/gymnebula-proxy.conf
sudo install -m 644 infra/web/nginx-gymnebula.conf /etc/nginx/sites-available/gymnebula
sudo ln -sf /etc/nginx/sites-available/gymnebula /etc/nginx/sites-enabled/gymnebula
sudo rm -f /etc/nginx/sites-enabled/default          # el sitio por defecto escucha en todas las interfaces
sudo install -D -m 644 infra/comun/nginx-reinicio.conf /etc/systemd/system/nginx.service.d/10-reinicio.conf
sudo systemctl daemon-reload                         # nginx se reinicia solo si muere
sudo nginx -t
sudo systemctl enable nginx
sudo systemctl restart nginx
sudo ss -ltnp | grep nginx
