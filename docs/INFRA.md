# Infraestructura de GymNebula

Tres VMs en VMware Workstation Pro sobre el PC del alumno. El PC hace de cliente "de Internet".

## Máquinas

| VM | SO | CPU / RAM / disco | Función |
|---|---|---|---|
| web | Ubuntu Server 24.04.5 LTS | 2 / 2 GB / 15 GB | Nginx: sirve el front y hace de proxy inverso hacia la API. Único servicio publicado |
| app | Ubuntu Server 24.04.5 LTS | 2 / 4 GB / 20 GB | API Node/Express + MySQL (MySQL solo en 127.0.0.1) |
| admin | Xubuntu 24.04.5 LTS | 2 / 4 GB / 25 GB | Puesto de gestión: SSH y panel de administración |

## Redes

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
  Se borran usuario anónimo y BD `test`. La API usa el usuario `gymnebula` con solo SELECT e INSERT.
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

Pendiente conocido: la CSP lleva `'unsafe-inline'` en scripts porque el front usa `onclick=""`;
se quitará al corregir el front en el fork.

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
