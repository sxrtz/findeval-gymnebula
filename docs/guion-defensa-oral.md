# Guion de defensa para aprenderte — GymNebula

Esto es lo que **dices** en la defensa. No lo memorices palabra por palabra: quédate con las ideas y, sobre
todo, con el **porqué** de cada decisión (es lo que más puntúa, requisito 15). Lo técnico (comandos para los
cambios en vivo) está en `defensa.md`; esto es el discurso.

> Consejo: habla despacio, señala el esquema de red mientras explicas, y cuando no sepas algo di "lo compruebo
> ahora mismo" y tira del comando. Demostrar > recitar.

---

## 0. Apertura (30 segundos)

> "Buenas. He desplegado GymNebula, que es una SPA con una API en Node y una base de datos MySQL. Lo he
> montado en **dos capas** y con un criterio: que sea seguro, que cada decisión esté justificada, y que si algo
> falla se note poco. Os enseño primero la arquitectura y luego lo que me pidáis."

---

## 1. La arquitectura (2–3 min, con el esquema de red delante)

> "Tengo **tres máquinas** en **tres redes** separadas:
>
> - **web**, en una **DMZ**. Es lo único publicado. Lleva Nginx, que sirve la página y hace de **proxy** hacia
>   la API. Es la única máquina que ve 'Internet'.
> - **app**, en una **red interna**. Tiene la API de Node y la base de datos MariaDB. **No tiene tarjeta en la
>   red externa**, así que desde 'Internet' no hay forma de llegar a ella. La base de datos solo escucha en
>   127.0.0.1.
> - **admin**, en una **red de gestión**. Desde aquí administro: SSH y el panel de administración.
>
> La idea de seguridad es **denegar por defecto**: el firewall bloquea todo —entrada, salida y reenvío— y solo
> abro los flujos que necesito, que son los F1 a F7 del esquema. Y defensa en profundidad: si alguien entra en
> web, no llega ni a la base de datos ni al panel."

Si preguntan "¿cómo recibe el usuario los datos si la API no se ve?":
> "Porque Nginx está en el **mismo origen**: sirve la web y reenvía las llamadas `/api` a la API interna. El
> navegador solo habla con web; web habla con la API por la red interna. La API nunca se expone."

---

## 2. Punto por punto (lo que dices si te preguntan por cada requisito)

**Req 1 — La app funciona.**
> "Funciona de punta a punta: me registro, entro, veo las clases y reservo. Os lo enseño en el navegador."

**Req 2 — Red documentada y deny por defecto.**
> "Aquí está el esquema: máquinas, redes, IPs, puertos y quién habla con quién. Todo lo que no está en esta
> tabla de flujos está denegado. Uso nftables con política `drop` en las tres cadenas."

**Req 3 — Solo lo público publicado.**
> "Lo único accesible desde fuera es Nginx en web, por 443. La API y la base de datos no tienen ninguna IP
> alcanzable desde 'Internet'. Los datos llegan a través del proxy de Nginx."

**Req 4 — Administración solo desde gestión.**
> "El SSH y el panel solo se puede usar desde la máquina admin, por la red de gestión, y encima filtrado por su
> IP. Lo elegí así para que la administración no comparta camino con el tráfico público."

**Req 5 — La base de datos solo la toca quien la necesita.**
> "MariaDB solo escucha en 127.0.0.1, así que solo la ve la API de su propia máquina. Y la cuenta que usa la
> API tiene privilegios mínimos: SELECT, INSERT y solo UPDATE sobre la columna de contraseña. No puede borrar
> ni cambiar tablas."

**Req 6 — Web de admin con verificación extra.**
> "El panel pide un **certificado de cliente** (mTLS) antes de servir nada. Sin el certificado, Nginx responde
> 400 y no se ve ni la página de login. Lo elegí frente a una contraseña extra porque no se puede sacar por
> fuerza bruta, va ligado a una máquina concreta y se comprueba en el propio TLS, antes de llegar a la app."

**Req 7 — Contención si cae el público.**
> "Si alguien compromete web, el firewall de salida de web solo le deja hablar con la API por el 3000. No llega
> a la base de datos, ni al panel, ni al SSH de app. Y además la API pública **no tiene** las rutas de
> administración: esas solo están en 127.0.0.1 de app y en el panel. Os lo demuestro desde web."

**Req 8 — Bastionado de Nginx.**
> "Tengo el checklist aplicado: oculto la versión, bloqueo métodos raros con 405, los ficheros ocultos dan 404,
> límite de tamaño de cuerpo, timeouts contra slowloris, solo TLS 1.2 y 1.3, cabeceras de seguridad (HSTS, CSP,
> X-Frame-Options…) y límite de intentos en el login. Tengo las pruebas en capturas y un script que lo verifica."

**Req 9 — Docker, justificado.**
> "He decidido **no** usar Docker. Son solo dos servicios en una VM dedicada; el aislamiento ya lo dan la propia
> VM, un usuario de sistema sin shell y el bastionado de systemd. Docker además metería sus propias reglas de
> red por delante del firewall de la máquina, que es justo lo que no quiero. Menos piezas, y los cambios en
> directo más rápidos."

**Req 10 — Análisis de fallos.**
> "He documentado qué pasa si cae cada pieza y lo he probado de verdad: si muere Nginx o la API, systemd los
> levanta solos en unos segundos; si cae la base de datos, la API da error controlado y se recupera cuando
> vuelve. El punto único de fallo es app, porque tiene API y base de datos juntas; lo digo abiertamente y
> propongo copias y réplica como mejora."

**Req 11 — Tests.**
> "Tengo 46 tests con Jest y Supertest: unitarios y de integración de la API, más tests de regresión de cada
> vulnerabilidad corregida. En la documentación explico qué cubren y qué no (por ejemplo, la configuración de
> red se valida aparte con sus propios scripts)."

**Req 12–14 — Auditoría y remediación.**
> "Hice una auditoría con 17 hallazgos. Cada uno con su fuente y sumidero, cómo se explota, la severidad, la
> corrección y la verificación. Los escaneé con Semgrep y npm audit, los exploté en el laboratorio, los corregí
> en el fork —un commit por tema— y lo volví a comprobar: los exploits ya fallan y npm audit de producción está
> a cero. Los falsos positivos los dejo explicados, no escondidos."

**Req 15 — Justificación.**
> "Cada decisión está razonada en la documentación: por qué dos capas, por qué nftables y no ufw, por qué mTLS,
> por qué sin Docker, por qué cada puerto. No hay nada puesto 'porque sí'."

---

## 3. Si te piden un cambio en vivo (qué dices mientras lo haces)

La idea: **narra lo que haces** y apóyate en los comandos de `defensa.md`.

- **"Abre/cierra un puerto":**
  > "Vale. Las reglas están en el fichero de nftables. Añado/quito la regla y la aplico; como la política es
  > denegar por defecto, con quitar la regla ya queda cerrado." (comando en `defensa.md`)
- **"Bloquea esta IP":**
  > "Meto una regla de drop para esa IP de origen, ahora mismo." 
- **"Cambia una cabecera o la CSP":**
  > "Lo toco en la configuración de Nginx, hago `nginx -t` para comprobar que no rompo nada y recargo."
- **"Enséñame que la base de datos no se ve desde fuera":**
  > "Desde el PC intento conectar al 3306 de app y veis que no hay ruta; y en app os enseño que MariaDB solo
  > escucha en 127.0.0.1."
- **"Reprodúceme un exploit":**
  > "La versión desplegada está corregida, así que fallan. Si queréis verlo funcionando, despliego un momento la
  > rama vulnerable, que la tengo guardada a propósito para esto, lo enseño y vuelvo a la segura."
- **"Enséñame un test":**
  > "Lanzo la suite; son 46 y están en verde. Si queréis, os enseño el test que cubre tal vulnerabilidad."

Si algo se te resiste:
> "Dadme un segundo, lo compruebo en los logs." (y tiras de `journalctl` / los logs de Nginx)

---

## 4. Preguntas que suelen caer

- **"¿Por qué nftables y no ufw?"**
  > "Porque el fichero entero es la documentación de la política, se aplica de forma atómica y me deja denegar
  > por defecto también en la salida, no solo en la entrada."
- **"¿Y si cae app?"**
  > "Es mi punto único de fallo: la web carga pero `/api` da error. Lo asumo y propongo como mejora separar la
  > base de datos y hacer copias automáticas."
- **"¿Dónde está el secreto del JWT?"**
  > "Fuera del código, en un fichero que solo lee root y el servicio, generado en el despliegue. En el repo solo
  > hay un valor de desarrollo."
- **"¿Las contraseñas?"**
  > "Con scrypt y sal. Las antiguas estaban en MD5 y las migro a scrypt la primera vez que el usuario entra."
- **"¿Esto es seguro de verdad o lo has maquillado?"**
  > "Os enseño los exploits antes y después, los commits de cada corrección y el npm audit a cero. Y los falsos
  > positivos del escáner los dejo explicados."

---

## 5. Cierre

> "En resumen: dos capas, denegar por defecto, administración aislada con certificado, bastionado, recuperación
> automática ante fallos, tests y una auditoría con todo corregido y verificado. Lo que queráis cambiar, lo
> cambio ahora."

Respira. Lo tienes montado y probado. Suerte.
