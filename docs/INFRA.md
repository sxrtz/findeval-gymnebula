# Infraestructura de GymNebula

Tres VMs en VMware Workstation Pro sobre el PC del alumno. El PC hace de cliente "de Internet".

## Máquinas

| VM | SO | CPU / RAM / disco | Función |
|---|---|---|---|
| web | Ubuntu Server 24.04.5 LTS | 2 / 2 GB / 15 GB | Nginx: sirve el front y hace de proxy inverso hacia la API. Único servicio publicado |
| app | Ubuntu Server 24.04.5 LTS | 2 / 4 GB / 20 GB | API Node/Express + MySQL (MySQL solo en 127.0.0.1) |
| admin | Xubuntu 24.04.5 LTS | 2 / 4 GB / 25 GB | Puesto de gestión: SSH y panel de administración |

## Redes

![Esquema de red de GymNebula: máquinas, redes, IPs, puertos y flujos permitidos](esquema-red.png)

| Red | Tipo en VMware | Subred | Miembros |
|---|---|---|---|
| externa ("Internet") | VMnet3, solo host, sin DHCP | 192.168.50.0/24 | PC .1, web .10 |
| interna | Segmento LAN `interna` | 10.0.20.0/24 | web .10, app .20 |
| gestion | Segmento LAN `gestion` | 10.0.99.0/24 | admin .5, web .10, app .20 |
| NAT (temporal) | VMnet8 | DHCP | todas, solo durante la instalación; se retira al final |

Configuración: `infra/<vm>/60-gymnebula.yaml` (netplan). Las tarjetas se identifican por MAC y se
renombran por su función (`externa`, `interna`, `gestion`).

## Tabla de flujos (todo lo demás está denegado)

| # | Origen | Destino | Puerto | Motivo |
|---|---|---|---|---|
| F1 | Clientes (externa) | web 192.168.50.10 | TCP 80 | Solo redirección a HTTPS |
| F2 | Clientes (externa) | web 192.168.50.10 | TCP 443 | Web pública (front + /api) |
| F3 | web 10.0.20.10 | app 10.0.20.20 | TCP 3000 | Nginx -> API (único camino hacia la API) |
| F4 | admin 10.0.99.5 | web 10.0.99.10 | TCP 22 | Administración por SSH (solo clave) |
| F5 | admin 10.0.99.5 | app 10.0.99.20 | TCP 22 | Administración por SSH (solo clave) |
| F6 | admin 10.0.99.5 | web / app | ICMP echo | Diagnóstico |
| F7 | admin 10.0.99.5 | app 10.0.99.20 | TCP 8443 | Panel de administración (HTTPS + certificado de cliente) |
| — | Nginx del panel (app) | API de admin (app) | 127.0.0.1:3001 | Local; solo login y /api/admin |
| — | API (app) | MySQL (app) | 127.0.0.1:3306 | Local; MySQL no escucha en la red |

## Justificación de las decisiones

- **Dos capas separadas (web en DMZ, app en red interna).** Es lo que pide la opción B y además
  contesta al requisito 3: el usuario recibe los datos de la API a través de Nginx (mismo origen,
  `/api`), así que la API no necesita ninguna IP alcanzable desde fuera. app ni siquiera tiene
  tarjeta en la red externa: no hay ruta desde "Internet" hasta ella.
- **API y MySQL en la misma VM, MySQL en 127.0.0.1.** La BD solo la toca la API (requisito 5) y no
  está expuesta ni a web. Si comprometen web, lo único que alcanza es el puerto 3000 de la API
  (requisito 7); no llega a MySQL ni al SSH de app.
- **Red de gestión aparte.** SSH (y el panel de administración) solo entran por un segmento al que
  solo está conectada admin, y además filtrado por IP de origen (requisito 4). Ni web ni app pueden
  iniciar conexiones hacia gestión (salida denegada por defecto).
- **Segmentos LAN para interna y gestión, solo-host para externa.** Los segmentos LAN no tienen
  adaptador en el PC: ni el anfitrión puede entrar en ellos. La externa necesita al PC como cliente.
- **IPs fijas y sin puerta de enlace.** Direcciones predecibles para las reglas de firewall y sin
  rutas por defecto: web y app no pueden salir a Internet una vez retirada la NAT (si las
  comprometen, no pueden descargar herramientas ni exfiltrar datos directamente).
- **Sin DHCP ni Router Advertisements** en las redes del proyecto: nadie puede asignar direcciones
  o inyectar rutas.
- **Nombres de interfaz por función.** Las reglas se leen como "lo que entra por externa", lo que
  reduce errores al cambiar reglas en directo.

## Firewall (nftables)

`infra/web/nftables.conf` y `infra/app/nftables.conf`, instalados como `/etc/nftables.conf`.

- **nftables y no ufw:** el fichero completo es la documentación de la política, se aplica de forma
  atómica (`nft -f`) y permite política por defecto `drop` también en **salida** y **reenvío**,
  no solo en entrada.
- **Política por defecto `drop` en las tres cadenas;** se permite `established,related` y se
  abren únicamente los flujos F1–F6.
- **Salida filtrada:** web solo puede iniciar conexiones hacia app:3000; app no puede iniciar
  ninguna. La única excepción es la tarjeta NAT durante la instalación (regla marcada TEMPORAL).
- **Registro de lo descartado** con límite de 10/minuto para tener evidencias sin llenar el disco.

## SSH

`infra/comun/10-gymnebula-sshd.conf` en `/etc/ssh/sshd_config.d/` de web y app: solo clave pública
(la clave ed25519 vive únicamente en admin), sin root, `AllowUsers sergio@10.0.99.5`, sin reenvío
de puertos (para que SSH no sirva de túnel que se salte el firewall) y límites de intentos.
El nombre `10-` hace que se lea antes que `50-cloud-init.conf`, que trae `PasswordAuthentication yes`.

## Despliegue de la aplicación (sin Docker)

**Decisión: sin Docker** (requisito 9). Son solo dos servicios (API y MariaDB) en una VM dedicada:
un contenedor no añade aislamiento que no den ya la VM, el usuario de sistema y el bastionado de
systemd, y obligaría a gestionar que Docker inserta sus propias reglas de red por delante del
firewall de la máquina. Menos piezas = cambios en directo más rápidos y seguros.

### app — `infra/app/desplegar.sh`
- **MariaDB 10.11** (paquete de Ubuntu, con parches de seguridad de la distribución), configurada en
  `infra/app/60-gymnebula.cnf`: `bind-address = 127.0.0.1`, `skip-name-resolve`, `local-infile = 0`.
  Se borran usuario anónimo y BD `test`. La API usa el usuario `gymnebula` con solo SELECT, INSERT y
  UPDATE sobre la columna `password` (para migrar los hashes MD5 antiguos a scrypt; no puede borrar ni alterar tablas).
- **Node.js 26 LTS** desde el binario oficial de nodejs.org, **verificado con su SHA256** antes de
  instalarlo (el `nodejs` de Ubuntu 24.04 es la 18, ya sin soporte de Node).
- **Código en `/opt/gymnebula/api`, propiedad de root** y solo legible por el grupo del servicio: si
  comprometen la API no puede modificar su propio código. Dependencias con `npm ci --omit=dev
  --ignore-scripts` (exactamente el lockfile, sin herramientas de test, sin ejecutar scripts).
- **Servicio systemd `gymnebula-api`** (`infra/app/gymnebula-api.service`) con usuario de sistema
  `gymnebula` sin shell, `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, sin capabilities.
  Se reinicia solo si falla.

### web — `infra/web/desplegar.sh`
Nginx 1.24 (Ubuntu) escuchando **solo en 192.168.50.10** (nunca en interna ni gestión):

| Control (checklist de bastionado) | Cómo |
|---|---|
| Información expuesta | `server_tokens off`; se oculta `X-Powered-By` de Express |
| Índices | `autoindex off`; ficheros ocultos (`.git`, `.env`) devuelven 404 |
| Métodos | Solo GET, HEAD y POST; el resto 405 |
| Timeouts | cabecera/cuerpo/envío 10 s a nivel http (también en el puerto 80), keepalive 15 s, proxy 5/15 s (slowloris) |
| Tamaños | `client_max_body_size 16k` (413 si se supera) |
| Cabeceras de seguridad | HSTS, CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy |
| TLS | Solo TLS 1.2 y 1.3; HTTP (80) solo redirige a HTTPS |
| Fuerza bruta | `/api/login` limitado a 5/min por IP (429) |
| Administración | `/api/admin/` devuelve 404 desde la red externa |
| Logs | access y error propios del sitio en `/var/log/nginx/gymnebula.*` |

Certificado autofirmado (CN gymnebula.lab, SAN IP 192.168.50.10): en el laboratorio no hay DNS
público, así que no se puede usar una CA pública como Let's Encrypt.

Tras la auditoría, el front ya no tiene JavaScript en línea, así que la CSP usa `script-src 'self'`
(sin `'unsafe-inline'`): un XSS no podría ejecutar un script inyectado.

Probado en local antes de subirlo (Nginx 1.24 + Node 26 + MariaDB 10.11): 80->301, cabeceras
presentes, `/api/clases` vía proxy, `/api/admin/` 404, PUT 405, `.git` 404, login 429 a partir del
7.º intento, TLS 1.1 rechazado, cuerpo de 40 KB -> 413.

## Panel de administración (requisitos 4, 6 y 7)

- **Dónde:** Nginx en **app**, escuchando solo en **10.0.99.20:8443** (red de gestión). Firewall de app:
  8443 solo desde admin (F7). Ficheros: `panel/` (front sin código inline), `infra/app/nginx-panel.conf`,
  `infra/app/desplegar-panel.sh`.
- **Verificación adicional: certificado de cliente (mTLS).** Nginx exige un certificado firmado por la
  CA del laboratorio antes de servir nada; sin él responde `400 No required SSL certificate was sent`
  y **no se ve ni la página de login**. Después, el login normal de la API (rol admin).
  Se elige mTLS frente a una contraseña extra (HTTP Basic) porque no se puede adivinar por fuerza bruta,
  va ligado a una máquina concreta y se comprueba en el propio TLS, antes de llegar a la aplicación.
- **CA del laboratorio en admin** (`infra/admin/crear-pki.sh`): la clave de la CA nunca sale de admin;
  a app solo se le envía su certificado de servidor y la parte pública de la CA.
- **Separación de rutas en la API** (cambio en el fork): en producción la API levanta dos escuchas.
  La pública (10.0.20.20:3000, la que usa Nginx de web) **no tiene** rutas `/api/admin`; la de
  administración solo escucha en **127.0.0.1:3001** y solo tiene login y `/api/admin`. Así, si
  comprometen web, no hay ninguna ruta de administración a la que llegar (requisito 7), y además Nginx
  de web devuelve 404 para `/api/admin/`.

Probado en local (Nginx 1.24): sin certificado -> 400; certificado de otra CA -> 400; con el
certificado bueno -> panel, login de admin e ingresos; rutas públicas a través del panel -> 404.

### Pruebas del bastionado
- `infra/pruebas/bastionado-web.ps1` (desde el PC, red externa): redirección, métodos, ficheros ocultos,
  admin 404, versión oculta, X-Powered-By, límite de cuerpo, límite de login y cabeceras.
- `infra/pruebas/bastionado-web-local.sh` (en web): TLS 1.1 rechazado, TLS 1.2/1.3, timeout de conexión
  muda en 80 y 443, y logs.
- Hallazgo al preparar las pruebas: los timeouts estaban solo en el server de 443, así que el de 80
  esperaba los 60 s por defecto a una conexión muda. Se movieron al nivel http (`nginx-global.conf`):
  ahora ambos puertos cortan a los 10 s.
- **Resultado en las VMs (capturas 31 y 32):** todas las pruebas OK. Los 8 logins dan `401` seis veces
  (1 + ráfaga de 5) y después `429`; TLS 1.1 rechazado con `alert protocol version` (alerta 70); TLS 1.2
  negocia `ECDHE-RSA-AES256-GCM-SHA384` y TLS 1.3 `TLS_AES_256_GCM_SHA384`; las conexiones mudas se cortan
  a los 10 s en 80 y 443 y quedan en el access log como `400` sin petición; el error log registra el 413
  (`client intended to send too large body`) y el 429 (`limiting requests ... zone "login"`).

## Análisis de fallos (requisito 10)

Qué pasa si falla cada pieza, qué ve el usuario, qué sigue en pie y cómo se recupera. Las filas marcadas
con **(probado)** se han provocado de verdad; el resto es el comportamiento esperado por diseño.
Prueba en las VMs: `infra/pruebas/fallos.sh` (en web y en app) mata cada servicio con `kill -9` y
muestra el estado de systemd y los códigos HTTP antes, a 1 s y tras la recuperación (capturas 33, 34a y 34b).
En app, `systemctl kill` muestra el aviso `Failed to send signal SIGKILL to auxiliary processes: Invalid
argument` para la API y MariaDB: el proceso principal sí muere, como confirma el journal (`Failed with result
'signal'`, `status=9/KILL`) y el cambio de PID.

| Qué falla | Qué ve el usuario | Qué sigue funcionando | Cómo se detecta | Recuperación |
|---|---|---|---|---|
| **Nginx de web muere** | La web no carga (conexión rechazada) | API, BD, panel y SSH | `systemctl status nginx`, journal | El `nginx.service` de Ubuntu **no trae `Restart=`**: se quedaba caído. Se añadió un drop-in (`infra/comun/nginx-reinicio.conf`) y ahora systemd lo levanta a los 3 s **(probado, captura 33: HTTP 000 a 1 s y 200 a 6 s con PID nuevo; igual con el Nginx del panel en app, 34a)** |
| **VM web caída** | Sin servicio público | Datos, panel y administración | Desde admin no hay ping ni SSH a 10.0.99.10 | Arrancar la VM. web no guarda estado: si se pierde se rehace con `infra/web/desplegar.sh` (idempotente) |
| **API (Node) muere** | El front carga pero `/api` da **502** | BD; el panel carga pero su login también falla (las dos escuchas son el mismo proceso) | `systemctl status gymnebula-api`; en el error log de Nginx, `connect() failed (111: Connection refused) while connecting to upstream` (se ve en la captura 32, de cuando la API aún no estaba arrancada) | `Restart=on-failure` con `RestartSec=3`: vuelve sola a los 3 s **(probado, 34a: HTTP 000 a 1 s en las dos escuchas y 200 a 6 s, reinicios = 1)** |
| **Excepción en una ruta** | 500 en esa petición | Todo lo demás | Log del servicio | Antes una promesa rechazada **tumbaba Node** (`docs/evidencias/caida-por-promesa-rechazada.txt`). Ahora `asyncHandler` la manda al manejador de errores **(probado: test "robustez ante errores")** |
| **MariaDB muere de golpe** | Cada petición con datos da **500** con un mensaje genérico (tras corregir V5 ya no se filtra la pila) | La API sigue viva y el front carga | Hasta ahora **no se detectaba**: `/api/salud` seguía diciendo `ok: true` con la BD caída **(probado)**. Se añadió `/api/admin/salud`, que hace `SELECT 1` y da 503 | `mariadb.service` trae `Restart=on-abnormal` con 5 s **(probado, 34a/34b)**: a 1 s la API da 500 y `/api/admin/salud` 503; a los 5 s systemd reinicia MariaDB y, **por `Requires=`, para y vuelve a arrancar también la API** (en el journal: `Stopping gymnebula-api` justo tras `Scheduled restart job` de mariadb; la API cambia de PID con reinicios = 0). A los 13 s todo da 200. Sin el reinicio arrastrado, el pool de mysql2 también se habría reconectado solo (probado en local) |
| **`systemctl stop mariadb`** (parada a mano) | **502** en lugar de 500 | Front | Igual que arriba | Por `Requires=mariadb.service`, systemd para también la API. Al volver a arrancar MariaDB hay que arrancar la API (`systemctl start gymnebula-api`); al encender la VM arrancan las dos en orden (`After=`) |
| **VM app caída** | Front sí, pero toda la API da 502/504; panel inaccesible | web, admin | 502 en web; sin ping desde admin | Es el **punto único de fallo y donde viven los datos**. Mitigación: snapshots y copias `mysqldump` periódicas guardadas en admin (propuesta, ver abajo) |
| **Segmento interna caído** | 502/504 en `/api` | Panel y SSH (van por gestión) | Errores de upstream en el log de Nginx | Revisar la red en VMware |
| **Segmento gestión caído** | Nada: el servicio público sigue | Toda la aplicación | No hay SSH ni panel desde admin | Es el precio de aislar la administración: el acceso de emergencia es la consola de VMware |
| **VM admin perdida** | Nada | Toda la aplicación | — | Se pierden **la única clave SSH y la CA**, y SSH no acepta contraseña: solo quedaría la consola de VMware. Mitigación: copia cifrada y fuera de línea de `~/.ssh` y `~/pki`, y snapshot de admin |
| **Certificados caducados** | Aviso del navegador (web) o panel rechazado | El resto | Fecha en `openssl x509 -enddate` | Certificado de web y de panel/cliente: 365 días; CA: 730. Se renuevan borrando el fichero y relanzando el script que lo crea |
| **Disco lleno por logs** | Fallos al escribir (Nginx, MariaDB) | — | `df -h` | Los logs del sitio están en `/var/log/nginx/*.log`, que ya rota el logrotate de Ubuntu; journald limita su propio tamaño |
| **PC anfitrión caído** | Todo | Nada | — | Limitación del laboratorio: las tres VMs están en el mismo equipo. En producción irían en hosts distintos |

### Fallos de seguridad (si comprometen una máquina)
- **web:** contenida (requisito 7). Solo puede hablar con app:3000, donde no existen rutas de administración;
  no llega a MariaDB, ni al panel (8443), ni a SSH de app. Lo demuestran las capturas 17, 19 y 30.
- **app:** es la pieza crítica. El atacante leería la BD, pero la cuenta de la aplicación solo tiene
  `SELECT, INSERT` y solo `UPDATE(password)` (no puede borrar ni alterar tablas), el código es de root y el servicio no puede reescribirlo,
  y, una vez quitada la salida TEMPORAL por NAT, el firewall de salida de app solo deja tráfico ya establecido
  (no puede abrir conexiones nuevas hacia fuera).
- **admin:** tiene la clave SSH y la CA, así que quien la controle administra todo. Por eso admin no expone
  ningún servicio, solo está en la red de gestión y nadie puede conectarse a ella.

### Puntos únicos de fallo y mejoras fuera del alcance
app (API + BD en la misma VM) y el PC anfitrión. Para quitarlos harían falta una segunda web tras un balanceador,
réplica de MariaDB en otra máquina, copias automáticas (`mysqldump` diario desde admin por SSH) y
monitorización que consulte `/api/admin/salud` desde la red de gestión. Se dejan como propuesta: la
práctica pide dos capas y el valor está en que los fallos que sí pueden ocurrir aquí se detectan y se recuperan solos.

Cambios hechos a raíz de este análisis:
1. Reinicio automático de Nginx en web y en app (drop-in de systemd).
2. `/api/admin/salud`, que comprueba la BD. Solo existe en la escucha de administración
   (127.0.0.1:3001 y panel con certificado), así que desde web no se puede consultar el estado interno.
   Tiene tests en `separacion-admin.test.js`.
