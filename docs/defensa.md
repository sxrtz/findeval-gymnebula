# Guion de defensa — GymNebula

Guía para la defensa presencial: qué arrancar antes, qué contar, qué demostrar y cómo responder a los
cambios en vivo. Todos los comandos se escriben **desde el terminal de admin** (que es quien tiene SSH a
web y app), salvo los que digan "en el PC".

## 0. Antes de entrar a clase (arranque)

1. Enciende las tres VMs (deben estar en el snapshot **endurecido-ok**).
2. Comprueba que todo responde:
   ```
   # en admin
   ssh sergio@10.0.99.10 'systemctl is-active nginx'          # web -> active
   ssh sergio@10.0.99.20 'systemctl is-active gymnebula-api nginx mariadb'   # app -> active x3
   ```
3. Abre en el navegador de admin: `https://192.168.50.10` (la web pública) y `https://10.0.99.20:8443`
   (el panel, con el certificado ya importado en Firefox).
4. Ten a mano esta chuleta y el informe (`docs/informe.md`).

## 1. Presentación (3–5 min)

Hilo para contarlo:

1. **El problema.** Hay que poner en producción GymNebula de forma segura y defendible.
2. **La arquitectura (enséñala con la tabla de flujos del informe).** Tres máquinas y tres redes:
   - **web** en la DMZ: lo único publicado. Nginx sirve el front y hace de proxy a la API.
   - **app** en la red interna: API Node + MariaDB. **No tiene tarjeta en la red externa**, así que no
     hay ruta desde "Internet" hasta ella. MariaDB solo escucha en 127.0.0.1.
   - **admin** en la red de gestión: desde aquí se administra (SSH con clave y panel con certificado).
3. **La idea de seguridad:** política por defecto denegada (entrada, salida y reenvío), cada flujo abierto
   con su motivo, y defensa en profundidad (si cae web, no llega ni a la BD ni al panel).
4. **Lo que he añadido:** bastionado de Nginx, análisis de fallos con recuperación automática, suite de
   tests y una auditoría con 17 hallazgos corregidos y verificados.

Remata: "lo enseño funcionando y lo que me pidas lo cambio en directo".

## 2. Demos listas (por si pide "demuéstrame…")

### Req 2/3 — La API y la BD no se ven desde fuera
```
# en el PC (red externa):
curl -k https://192.168.50.10/api/clases      # OK: los datos llegan por el proxy
nc -zv 10.0.20.20 3000                         # falla: no hay ruta a la API
nc -zv 10.0.20.20 3306                         # falla: la BD no se ve
```
```
# en app: la BD solo en loopback
ssh sergio@10.0.99.20 'sudo ss -ltnp | grep 3306'   # 127.0.0.1:3306
```

### Req 7 — Contención: si cae web, no llega al panel ni a la BD
```
# en web (hazte pasar por "web comprometida"):
ssh sergio@10.0.99.10
curl -s -o /dev/null -w "%{http_code}\n" http://10.0.20.20:3000/api/admin/ingresos   # 404: la API pública no tiene admin
nc -zv 10.0.99.20 8443    # falla: web no llega al panel
nc -zv 10.0.99.20 3306    # falla: web no llega a la BD
sudo nft list ruleset | grep -A2 'out-drop'    # el firewall de salida de web lo bloquea
```

### Req 4/6 — Administración con verificación extra (panel mTLS)
- En el navegador de admin, abre `https://10.0.99.20:8443` **sin** el certificado seleccionado: da
  `400 No required SSL certificate was sent` (no se ve ni el login).
- Con el certificado: entra, login de admin (marta) y se ven los ingresos.
- Desde otra máquina (p. ej. web) no se llega: `nc -zv 10.0.99.20 8443` falla.

### Req 8 — Bastionado de Nginx
```
# en el PC:
powershell -ExecutionPolicy Bypass -File bastionado-web.ps1     # todo OK (métodos, .git 404, 413, 429, cabeceras)
# en web:
bash ~/gymnebula/infra/pruebas/bastionado-web-local.sh          # TLS 1.1 rechazado, timeouts, logs
```

### Req 10 — Análisis de fallos (recuperación automática)
```
# en app:
bash ~/gymnebula/infra/pruebas/fallos.sh     # mata cada servicio y enseña que vuelve solo
```

### Req 11 — Tests
```
# en app:
cd /opt/gymnebula/api && sudo -u gymnebula ... (o en una copia del repo):  npm test
# o desde ~/gymnebula si tienes las devDependencies:
cd ~/gymnebula/api && npm install && npm test     # 46 en verde
```
> Nota: en `/opt/gymnebula` solo están las dependencias de producción. Para enseñar los tests, hazlo en
> una copia del repo (`~/gymnebula/api`) con `npm install` (trae jest) y `npm test`.

### Req 12–14 — Auditoría: enseñar un exploit y su corrección
La versión desplegada está **corregida**, así que los exploits fallan (ya lo tienes en la captura 35). Si
el profe quiere ver un exploit **funcionando**, se despliega un momento la rama vulnerable en app:
```
# en app (temporal, para la demo):
cd ~/gymnebula && git checkout auditoria-base && bash infra/app/desplegar.sh
# en web:
bash ~/gymnebula/infra/pruebas/auditoria-exploits.sh      # ahora los exploits SÍ funcionan
# volver a la versión segura:
# en app:
cd ~/gymnebula && git checkout main && bash infra/app/desplegar.sh
```
Alternativa sin tocar nada: enseñar `docs/evidencias/exploits-antes.txt` (antes) y `exploits-despues.txt`
(después), y el `docs/informe.md`.

## 3. Cambios en vivo (lo que probablemente te pida)

### "Abre/cierra un puerto" o "añade una regla"
Las reglas están en `infra/<vm>/nftables.conf` (instaladas como `/etc/nftables.conf`).
Para un cambio rápido en caliente (se puede dejar luego en el fichero):
```
# en la VM que toque, ejemplos:
sudo nft add rule inet filtro input iifname "externa" tcp dport 8080 accept   # abrir 8080 desde externa
sudo nft -a list chain inet filtro input                                      # ver reglas con su handle
sudo nft delete rule inet filtro input handle <N>                             # cerrar (borrar una regla)
```
Para que persista: edítalo en `infra/<vm>/nftables.conf`, y aplícalo entero (atómico):
```
sudo nft -c -f infra/<vm>/nftables.conf && sudo install -m 644 infra/<vm>/nftables.conf /etc/nftables.conf && sudo systemctl restart nftables
```

### "Bloquea esta IP"
```
sudo nft add rule inet filtro input ip saddr 192.168.50.123 drop
```

### "Cambia una cabecera / la CSP / un timeout de Nginx"
Edita `infra/web/nginx-gymnebula.conf` (o `nginx-global.conf`), comprueba y recarga:
```
# en web, tras editar y copiar el fichero (o relanzando desplegar.sh):
sudo nginx -t && sudo systemctl reload nginx
curl -skI https://192.168.50.10/ | grep -i <la-cabecera>
```

### "Enséñame que un método está bloqueado / un fichero oculto no se sirve"
```
curl -skI -X PUT https://192.168.50.10/            # 405
curl -sk -o /dev/null -w "%{http_code}\n" https://192.168.50.10/.git/config   # 404
```

### "Añade un usuario admin / cambia un privilegio de BD"
Los privilegios están en `api/setup-usuario.sql` (la cuenta de la app: SELECT, INSERT y UPDATE(password)).
Para enseñar que no puede borrar:
```
# en app:
mysql -u gymnebula -p gymnebula -e "DELETE FROM reservas LIMIT 1;"   # falla: sin privilegio DELETE
```

### "Reinicia un servicio y enséñame que se recupera"
```
sudo systemctl kill -s KILL gymnebula-api ; sleep 4 ; systemctl is-active gymnebula-api   # vuelve a active
```

### "¿Y los logs?"
```
# web:
sudo tail -f /var/log/nginx/gymnebula.access.log
sudo tail -f /var/log/nginx/gymnebula.error.log
sudo journalctl -u nginx -n 30
# app:
sudo journalctl -u gymnebula-api -n 30
sudo nft list ruleset | grep -i log      # (los drops se registran con prefijo nft-*-drop)
```

## 4. Preguntas típicas y respuesta corta

- **¿Por qué sin Docker?** Son dos servicios en una VM dedicada; la VM + el usuario de sistema + el
  bastionado de systemd ya aíslan, y Docker metería sus reglas de red por delante del firewall. Menos
  piezas, cambios en directo más rápidos. (Requisito 9, justificado en el informe.)
- **¿Cómo recibe el usuario los datos si la API no se ve?** Mismo origen: Nginx de web sirve el front y
  reenvía `/api` a la API interna. El navegador solo habla con web.
- **¿Por qué mTLS en el panel y no una contraseña extra?** No se puede adivinar por fuerza bruta, va ligado
  a una máquina y se comprueba en el propio TLS, antes de llegar a la aplicación.
- **¿Qué pasa si cae app?** Es el punto único de fallo (API + BD). El front carga pero `/api` da 502. Está
  en el análisis de fallos, con la propuesta de copias `mysqldump` y réplica como mejora.
- **¿El secreto del JWT?** Fuera del código, en `/etc/gymnebula/api.env` (root:gymnebula 640), generado en
  el despliegue. En el repo solo hay un valor de desarrollo.

## 5. Reglas de oro

- Antes de cualquier demo, confirma en qué máquina estás (`hostname`).
- Si tocas algo en caliente, apúntalo para dejarlo también en el fichero del fork.
- Si algo se rompe en la demo, tienes el snapshot **endurecido-ok** para volver.
- No borres las VMs hasta tener la nota.
