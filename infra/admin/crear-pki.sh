#!/usr/bin/env bash
# CA del laboratorio y certificados del panel de administración.
# Se ejecuta en ADMIN: la clave privada de la CA (ca.key) nunca sale de esta máquina.
# Uso:  bash ~/gymnebula/infra/admin/crear-pki.sh
set -euo pipefail
D=~/pki
mkdir -p "$D" && chmod 700 "$D" && cd "$D"

echo "== 1. CA del laboratorio =="
[ -f ca.key ] || openssl genrsa -out ca.key 4096
[ -f ca.crt ] || openssl req -x509 -new -key ca.key -sha256 -days 730 -subj "/CN=CA GymNebula Lab" -out ca.crt

echo "== 2. Certificado de servidor del panel (app, 10.0.99.20) =="
if [ ! -f panel.crt ]; then
  openssl req -new -newkey rsa:3072 -nodes -keyout panel.key -subj "/CN=panel.gymnebula.lab" -out panel.csr
  openssl x509 -req -in panel.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 365 -sha256 -out panel.crt \
    -extfile <(printf "subjectAltName=IP:10.0.99.20,DNS:panel.gymnebula.lab\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature,keyEncipherment\n")
fi

echo "== 3. Certificado de cliente del administrador (para el navegador) =="
if [ ! -f admin-cliente.p12 ]; then
  openssl req -new -newkey rsa:3072 -nodes -keyout admin-cliente.key -subj "/CN=sergio (admin GymNebula)" -out admin-cliente.csr
  openssl x509 -req -in admin-cliente.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 365 -sha256 -out admin-cliente.crt \
    -extfile <(printf "extendedKeyUsage=clientAuth\nkeyUsage=digitalSignature\n")
  echo ">> Elige una contraseña para el fichero del certificado (la pedirá el navegador al importarlo):"
  openssl pkcs12 -export -in admin-cliente.crt -inkey admin-cliente.key -certfile ca.crt \
    -name "admin GymNebula" -out admin-cliente.p12
fi
chmod 600 ./*.key ./*.p12
rm -f ./*.csr

echo "== 4. Enviar a app SOLO lo que necesita el servidor del panel (nunca ca.key) =="
scp ca.crt panel.crt panel.key sergio@10.0.99.20:~/
echo "Listo. Certificado de cliente para importar en Firefox: $D/admin-cliente.p12"
