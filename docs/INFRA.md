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
