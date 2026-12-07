#!/usr/bin/env bash
# Análisis de fallos (requisito 10): mata de golpe (kill -9) cada servicio, mira qué ve el usuario
# mientras tanto y si systemd lo recupera solo. Al final deja todo arrancado.
# Uso (en web o en app):  bash ~/gymnebula/infra/pruebas/fallos.sh
set -u
sudo -v || exit 1

estado() {
  printf '  %-14s %-11s PID %-7s reinicios automáticos: %s\n' "$1" "$(systemctl is-active "$1")" \
    "$(systemctl show -p MainPID --value "$1")" "$(systemctl show -p NRestarts --value "$1")"
}
probar() { for u in "$@"; do echo "    $u -> HTTP $(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 "$u")"; done; }

matar() {   # $1 servicio, $2 segundos de espera, resto: URLs que se prueban antes y después
  local s=$1 espera=$2; shift 2
  echo "=== $s muere de golpe (kill -9) a las $(date +%T) ==="
  echo "  antes:";            estado "$s"; probar "$@"
  sudo systemctl kill -s KILL "$s"; sleep 1
  echo "  a 1 s:";            estado "$s"; probar "$@"
  sleep "$espera"
  echo "  a $((espera + 1)) s:"; estado "$s"; probar "$@"
  echo
}

asegurar() {   # si systemd no lo ha recuperado, se arranca a mano y se dice
  for s in "$@"; do
    systemctl is-active -q "$s" || { echo "  !! $s NO se ha recuperado solo: se arranca a mano"; sudo systemctl start "$s"; }
  done
}

echo "Pruebas de fallo en $(hostname) — $(date)"
echo "(HTTP 000 = no hay conexión; en el panel, 400 = Nginx vivo pidiendo el certificado)"
echo
case "$(hostname)" in
  web)
    matar nginx 5 https://192.168.50.10/ https://192.168.50.10/api/clases
    asegurar nginx
    ;;
  app)
    API=http://10.0.20.20:3000/api/clases
    BD=http://127.0.0.1:3001/api/admin/salud
    matar gymnebula-api 5 "$API" "$BD"
    asegurar gymnebula-api
    matar mariadb 12 "$API" "$BD"
    echo "  y la API, ¿qué ha hecho mientras MariaDB se reiniciaba?"; estado gymnebula-api; echo
    asegurar mariadb gymnebula-api
    matar nginx 5 https://10.0.99.20:8443/
    asegurar nginx
    ;;
  *) echo "Lánzalo en web o en app"; exit 1 ;;
esac

echo "=== Lo que ha registrado systemd ==="
sudo journalctl --since "-3min" -u nginx -u gymnebula-api -u mariadb --no-pager -o short \
  | grep -E "Main process exited|Scheduled restart|Started|Stopped|Stopping|Failed with" | tail -n 14
