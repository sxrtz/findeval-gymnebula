#!/usr/bin/env bash
# Pruebas del bastionado de Nginx que se lanzan EN la VM web: TLS, timeouts y logs.
# Uso (en web):  bash ~/gymnebula/infra/pruebas/bastionado-web-local.sh
IP=192.168.50.10
echo "=== TLS 1.1: debe RECHAZARSE (alert protocol version) ==="
echo | openssl s_client -connect $IP:443 -tls1_1 -cipher 'DEFAULT@SECLEVEL=0' 2>&1 | grep -E 'alert|Cipher is' | head -2
echo "=== TLS 1.2 y 1.3: deben funcionar ==="
for v in tls1_2 tls1_3; do echo | openssl s_client -connect $IP:443 -$v 2>/dev/null | grep -E '^New, ' | head -1; done
echo "=== Timeout de conexión muda (slowloris). Configurado: 10 s ==="
for p in 80 443; do
  inicio=$(date +%s)
  timeout 30 bash -c "exec 3<>/dev/tcp/$IP/$p; cat <&3 >/dev/null"
  echo "Puerto $p: Nginx cerró la conexión a los $(( $(date +%s) - inicio )) s"
done
echo "=== Últimas peticiones registradas (se ven los 404/405/413/429 de las pruebas) ==="
sudo tail -n 15 /var/log/nginx/gymnebula.access.log
echo "=== Últimos errores registrados ==="
sudo tail -n 5 /var/log/nginx/gymnebula.error.log
