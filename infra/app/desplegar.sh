#!/usr/bin/env bash
# Despliegue de la capa app: MariaDB + Node.js LTS oficial + API como servicio systemd.
# Uso (en app, desde la copia del fork):  bash ~/gymnebula/infra/app/desplegar.sh
# Es idempotente: se puede volver a lanzar para actualizar el código.
set -euo pipefail
cd "$(dirname "$0")/../.."          # raíz del repositorio
NODE_VER=v26.14.0                   # Node 26 "Lithium", LTS activa (dic 2026)

echo "== 1. MariaDB =="
sudo apt-get update -q
sudo apt-get install -y -q mariadb-server rsync libatomic1   # libatomic1: la necesita el binario oficial de Node 26
sudo install -m 644 infra/app/60-gymnebula.cnf /etc/mysql/mariadb.conf.d/60-gymnebula.cnf
sudo systemctl restart mariadb
sudo mysql -e "DROP USER IF EXISTS ''@'localhost'; DROP DATABASE IF EXISTS test;"
if ! sudo mysql -e 'USE gymnebula' 2>/dev/null; then
  sudo mysql < api/setup.sql
fi
# El hash scrypt (V7) ocupa ~104 caracteres; en despliegues antiguos la columna era VARCHAR(64).
sudo mysql gymnebula -e "ALTER TABLE usuarios MODIFY password VARCHAR(255) NOT NULL;"
sudo mysql < api/setup-usuario.sql

echo "== 2. Node.js $NODE_VER (binario oficial, verificado con SHA256) =="
if ! /usr/local/bin/node -v 2>/dev/null | grep -qx "$NODE_VER"; then
  (
    tmp=$(mktemp -d); cd "$tmp"
    f="node-$NODE_VER-linux-x64.tar.xz"
    curl -fsSLO "https://nodejs.org/dist/$NODE_VER/$f"
    curl -fsSL "https://nodejs.org/dist/$NODE_VER/SHASUMS256.txt" | grep " $f\$" | sha256sum -c -
    sudo rm -rf /usr/local/lib/nodejs && sudo mkdir -p /usr/local/lib/nodejs
    sudo tar -xJf "$f" -C /usr/local/lib/nodejs --strip-components=1
    sudo ln -sf /usr/local/lib/nodejs/bin/node /usr/local/lib/nodejs/bin/npm /usr/local/lib/nodejs/bin/npx /usr/local/bin/
    rm -rf "$tmp"
  )
fi
node -v

echo "== 3. Usuario de servicio y código en /opt/gymnebula =="
id gymnebula >/dev/null 2>&1 || sudo useradd --system --no-create-home --shell /usr/sbin/nologin gymnebula
sudo mkdir -p /opt/gymnebula/api
sudo rsync -a --delete --exclude node_modules --exclude tests --exclude coverage --exclude '*.sql' --exclude README.md api/ /opt/gymnebula/api/
# Solo dependencias de producción, exactamente las del lockfile, sin ejecutar scripts de instalación
# Solo producción, sin ejecutar scripts de instalación. npm ci exige que el lock case con la versión
# de npm; si el npm del sistema difiere del que generó el lock, se cae a npm install (mismo resultado,
# reconcilia el lock). El cd va dentro de sudo porque /opt/gymnebula es 750 root:gymnebula.
sudo bash -c "cd /opt/gymnebula/api && (npm ci --omit=dev --ignore-scripts --no-audit --no-fund || npm install --omit=dev --ignore-scripts --no-audit --no-fund)"
# El código es de root y el servicio solo puede leerlo: si comprometen la API no puede modificarse a sí misma
sudo chown -R root:gymnebula /opt/gymnebula
sudo find /opt/gymnebula -type d -exec chmod 750 {} +
sudo find /opt/gymnebula -type f -exec chmod 640 {} +

echo "== 4. Secretos fuera del código (V8): /etc/gymnebula/api.env =="
sudo mkdir -p /etc/gymnebula
# Se genera UNA vez un JWT_SECRET aleatorio y queda fuera de Git. Si el fichero ya existe, no se toca.
if [ ! -f /etc/gymnebula/api.env ]; then
  JWT=$(openssl rand -hex 32)
  printf 'JWT_SECRET=%s\nDB_PASSWORD=%s\n' "$JWT" "GymNeb2026!" | sudo tee /etc/gymnebula/api.env >/dev/null
fi
sudo chown root:gymnebula /etc/gymnebula/api.env
sudo chmod 640 /etc/gymnebula/api.env

echo "== 5. Servicio systemd =="
sudo install -m 644 infra/app/gymnebula-api.service /etc/systemd/system/gymnebula-api.service
sudo systemctl daemon-reload
sudo systemctl enable gymnebula-api
sudo systemctl restart gymnebula-api
sleep 2
systemctl --no-pager --lines=0 status gymnebula-api
echo "== Prueba local =="
curl -s http://10.0.20.20:3000/api/salud; echo "   <- API pública (10.0.20.20:3000)"
curl -s http://127.0.0.1:3001/api/salud; echo "   <- API de administración (127.0.0.1:3001)"
curl -s http://127.0.0.1:3001/api/admin/salud; echo "   <- conexión con MariaDB"
