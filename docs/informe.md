# Informe de auditoría de seguridad — GymNebula (API de reservas)

**Proyecto:** findeval-gymnebula (opción B) · **Fork auditado:** https://github.com/sxrtz/findeval-gymnebula
**Autor:** Sortxz · **Fecha:** 7 de diciembre de 2026 · **Alcance:** código de la aplicación (API Node/Express, front SPA y configuración de despliegue).

> Material de laboratorio: el proyecto trae vulnerabilidades deliberadas. Toda la explotación se ha hecho en
> localhost y en las redes del laboratorio (192.168.50.0/24, 10.0.20.0/24, 10.0.99.0/24). Nada fuera del aula.

## 1. Metodología

Auditoría de caja blanca (se dispone del código) combinada con pruebas dinámicas contra la aplicación desplegada.

| Herramienta | Versión | Uso | Evidencia |
|---|---|---|---|
| Lectura manual del código | — | Flujo fuente→sumidero de cada entrada de usuario | este informe |
| Semgrep | 1.188.0 | Análisis estático (reglas comunitarias `semgrep/semgrep-rules`: `javascript/`, `generic/secrets`) | `evidencias/semgrep-inicial.txt`, `evidencias/semgrep-despues.txt` |
| npm audit | npm 10 | Dependencias con CVE conocidos | `evidencias/npm-audit-inicial.txt`, `evidencias/npm-audit-despues.txt` |
| Pruebas de explotación propias | `infra/pruebas/auditoria-exploits.sh` | PoCs inofensivas contra la API desplegada | `evidencias/exploits-antes.txt`, `evidencias/exploits-despues.txt` |
| Jest + Supertest | 30 / 7 | Tests de regresión de cada corrección | `api/tests/seguridad.test.js` |

**Comandos:**

```
semgrep scan --metrics=off --config <reglas> --exclude node_modules --exclude coverage --exclude tests api web panel
cd api && npm audit --omit=dev
bash infra/pruebas/auditoria-exploits.sh          # en la VM web, contra https://192.168.50.10
```

**Reproducibilidad.** El estado vulnerable original está en la rama **`auditoria-base`** del fork; las correcciones
están en **`main`**. Así cada exploit se puede repetir en la defensa: se despliega una rama u otra con los mismos
scripts idempotentes (`infra/*/desplegar.sh`).

**Severidad.** Se clasifica como Crítica / Alta / Media / Baja según impacto y facilidad de explotación, en el
contexto de ESTE despliegue (dos capas, API interna no publicada). Una misma clase de fallo puede bajar de
severidad porque la arquitectura la contiene; se indica cuando es el caso.

## 2. Resumen de hallazgos

| ID | Vulnerabilidad | Severidad | Estado |
|---|---|---|---|
| V1 | Mass assignment: alta como `admin` desde el registro público | Alta | Corregida |
| V2 | IDOR en `/api/reservas/:id` (datos y email de otros) | Alta | Corregida |
| V3 | SSTI en EJS → ejecución de código en el servidor | Crítica | Corregida |
| V4 | XSS reflejado en el diploma | Alta | Corregida |
| V5 | Fuga de información: la pila de error llega al cliente | Media | Corregida |
| V6 | CORS `*` junto con `Allow-Credentials: true` | Media | Corregida |
| V7 | Contraseñas en MD5 sin sal | Alta | Corregida |
| V8 | Secretos en el código (`JWT_SECRET`, contraseña de BD) | Alta | Corregida |
| V9 | JWT: secreto débil, 24 h, algoritmo no fijado | Alta | Corregida |
| V10 | Token en `localStorage`; "Salir" no lo borra | Media | Corregida |
| V11 | XSS en el front por `innerHTML` con datos de la API | Media | Corregida |
| V12 | Sin límite de intentos de login ni política de contraseñas | Media | Corregida |
| V13 | Sin validación de entrada | Media | Corregida |
| V14 | Sin cabeceras de seguridad; `X-Powered-By` visible | Media | Corregida (Nginx + app) |
| V15 | La API escucha en todas las interfaces | Alta | Corregida (despliegue) |
| V16 | Dependencias con CVE (ejs, mysql2, jsonwebtoken…) | Crítica | Corregida |
| V17 | Credenciales triviales publicadas en el README | Media | Corregida |

Las dependencias del `package.json` original (ver `evidencias/npm-audit-inicial.txt`) daban **11 vulnerabilidades
de producción (2 críticas, 5 altas, 4 bajas)**; tras actualizar, **0** (`evidencias/npm-audit-despues.txt`).

---

## 3. Hallazgos

Cada hallazgo indica la línea del código **vulnerable** (rama `auditoria-base`). La corrección referencia el
**commit** por su asunto (en `main` del fork).

### V3 — Inyección de plantillas del lado servidor (SSTI) · Crítica

- **Fuente → sumidero.** `req.query.texto` (`api/app.js`) → se concatena en una cadena que se pasa a
  `ejs.render(plantilla, {})`. El texto del usuario se compila como **plantilla EJS**, no como dato.
  ```js
  const plantilla = '<h2>Diploma ' + texto + '</h2>...';
  res.type('html').send(ejs.render(plantilla, {}));   // sumidero
  ```
- **Evidencia / explotación.** `GET /api/diploma?texto=<%= 7*7 %>` devuelve `Diploma 49`;
  `texto=<%= process.version %>` devuelve la versión de Node del servidor. Es **ejecución de código** en el
  servidor, y la ruta **no requiere login**. Ver `evidencias/exploits-antes.txt` (bloque V3).
- **Severidad.** Crítica: RCE no autenticado. CVSS alto (confidencialidad/integridad/disponibilidad del servidor).
- **Corrección.** Commit *"fix(api): corrige V1,V2,V3,V4,V5,V6,V7,V9,V12,V13,V14…"*. Se deja de usar EJS: el texto se
  **escapa** (`&`,`<`,`>`,`"`,`'`) y se inserta como texto. Además se elimina la dependencia `ejs` (ver V16).
- **Verificación.** Test `V3 SSTI` en `seguridad.test.js`; `exploits-despues.txt` muestra `Diploma &lt;%= 7*7 %&gt;`
  (ya no ejecuta). Semgrep ya no marca `express-insecure-template-usage` ni `res-render-injection`.

### V16 — Dependencias con vulnerabilidades conocidas · Crítica

- **Fuente → sumidero.** `api/package.json`: `ejs 3.1.6`, `mysql2 2.3.3`, `jsonwebtoken 8.5.1`, `express 4.17.1`.
- **Evidencia / explotación.** `npm audit` (`evidencias/npm-audit-inicial.txt`): mysql2 **RCE crítico**, ejs
  **inyección de plantillas crítica**, express/jsonwebtoken/qs/body-parser/path-to-regexp altas.
- **Severidad.** Crítica (hay RCE entre los CVE).
- **Corrección.** Commit *"fix(api): V16 actualiza dependencias y elimina ejs/cookie-parser sin usar"*:
  `express ^4.21.2`, `jsonwebtoken ^9`, `mysql2 ^3`; se quitan `ejs` y `cookie-parser` (no se usaban).
- **Verificación.** `npm audit --omit=dev` → **0 vulnerabilidades** (`evidencias/npm-audit-despues.txt`); los 46 tests
  siguen en verde con las versiones nuevas.

### V1 — Mass assignment: alta como administrador · Alta

- **Fuente → sumidero.** `req.body.role` → `INSERT INTO usuarios (...role...)`. El registro público copia el campo
  `role` del cuerpo: `const rolFinal = role || 'cliente'`.
- **Evidencia / explotación.** `POST /api/registro {"email","password","role":"admin"}` crea un usuario **admin**;
  el token del login siguiente lleva `"role":"admin"` (`exploits-antes.txt`, bloque V1).
- **Severidad.** Alta: escalada de privilegios a administrador por cualquiera.
- **Corrección.** El registro **no lee** `role` del cuerpo; inserta siempre `'cliente'`.
- **Verificación.** Test `V1 mass assignment`; en `exploits-despues.txt` el registro con `role:admin` se rechaza.

### V2 — IDOR en consulta de reservas · Alta

- **Fuente → sumidero.** `req.params.id` → `SELECT ... FROM reservas WHERE r.id = ?`. Se devuelve la fila sin
  comprobar que la reserva sea del usuario del token; además incluye el **email** del dueño.
- **Evidencia / explotación.** Con el token de un usuario cualquiera, `GET /api/reservas/1` (de otra persona)
  devuelve sus datos y su email (`exploits-antes.txt`, bloque V2).
- **Severidad.** Alta: acceso a datos personales de otros usuarios (enumeración por id secuencial).
- **Corrección.** Se comprueba `fila.usuario_id === req.user.sub` (o rol admin); si no, **404** (no se revela si existe).
- **Verificación.** Test `V2 IDOR`; en `exploits-despues.txt` la petición sin token/ajena ya no devuelve datos.

### V4 — XSS reflejado en el diploma · Alta

- **Fuente → sumidero.** `req.query.texto` → HTML de respuesta sin escapar (misma ruta que V3).
- **Evidencia / explotación.** `GET /api/diploma?texto=<script>alert(1)</script>` devuelve el `<script>` tal cual;
  se ejecuta en el navegador de quien abra el enlace. Sin autenticación.
- **Severidad.** Alta: XSS reflejado entregable por enlace; con V10 (token en `localStorage`) permitía robar la sesión.
- **Corrección.** El texto se **escapa** antes de insertarlo (mismo commit que V3).
- **Verificación.** Test `V4 XSS reflejado`; `exploits-despues.txt` muestra `&lt;script&gt;` (escapado).

### V7 — Contraseñas en MD5 sin sal · Alta

- **Fuente → sumidero.** `crypto.createHash('md5')` para guardar y comparar contraseñas; la BD trae hashes MD5.
- **Evidencia / explotación.** MD5 es rápido y sin sal: las contraseñas del volcado se rompen con tablas rainbow
  al instante (p. ej. `e10adc3949ba59abbe56e057f20f883e` = `123456`). Con V5/V16 el riesgo de volcado es real.
- **Severidad.** Alta: compromiso masivo de credenciales si se filtra la tabla.
- **Corrección.** `scrypt` con sal de 16 bytes por usuario (`scrypt$<sal>$<hash>`) y comparación en tiempo constante.
  Compatibilidad: un hash MD5 antiguo aún valida y **se migra a scrypt** en el primer login (la cuenta de BD solo
  tiene `UPDATE(password)`). Columna `password` ampliada a `VARCHAR(255)`.
- **Verificación.** Tests `V7 hash` y *"contraseñas heredadas (MD5)…"*; `exploits-despues` muestra el hash guardado
  con prefijo `scrypt$`.

### V8 — Secretos en el código · Alta

- **Fuente → sumidero.** `api/config.js`: `JWT_SECRET: 'gyb-2026-jwt-secret-951'` y la contraseña de la BD, ambos
  versionados en Git.
- **Evidencia / explotación.** Quien lea el repo conoce el secreto de firma del JWT y puede **forjar tokens** (ver V9).
- **Severidad.** Alta.
- **Corrección.** Commit *"fix(infra): V8 secretos fuera del código…"*: los secretos vienen de variables de entorno
  (`/etc/gymnebula/api.env`, `root:gymnebula` 640, generado en el despliegue con `openssl rand -hex 32`, fuera de Git).
  `config.js` solo deja un valor de desarrollo.
- **Verificación.** Tras el despliegue, el `JWT_SECRET` real no está en el repo; el token forjado con el secreto del
  repo **ya no se acepta** (`exploits-despues.txt`, bloque V9: *Token inválido*).

### V9 — JWT débil · Alta

- **Fuente → sumidero.** `jwt.sign(..., CONFIG.JWT_SECRET, { expiresIn:'24h' })` y `jwt.verify(token, SECRET)` sin
  fijar el algoritmo.
- **Evidencia / explotación.** Con el secreto de V8 se forja un token de cualquier usuario (incluido admin) sin
  contraseña (`exploits-antes.txt`, bloque V9). Al no fijar `algorithms`, un verificador laxo acepta `alg:none`.
- **Severidad.** Alta: suplantación total.
- **Corrección.** Secreto fuerte por entorno (V8), `expiresIn:'8h'`, `algorithm:'HS256'` al firmar y
  `algorithms:['HS256']` al verificar.
- **Verificación.** Tests `V9 JWT (alg none)`; el token forjado con el secreto del repo se rechaza.

### V15 — La API escucha en todas las interfaces · Alta

- **Fuente → sumidero.** `server.js`: `app.listen(3000)` sin host → `0.0.0.0`.
- **Evidencia / explotación.** La API quedaría accesible por cualquier interfaz, también la externa.
- **Severidad.** Alta en origen; el diseño de red la mitiga.
- **Corrección.** El servicio arranca con `SEPARAR_ADMIN=1` y `API_HOST=10.0.20.20`: la API pública solo escucha en
  la IP interna y la de administración solo en `127.0.0.1:3001` (`infra/app/gymnebula-api.service`, `server.js`).
- **Verificación.** `ss -ltnp` en app muestra la escucha solo en 10.0.20.20:3000 y 127.0.0.1:3001 (captura 26); la BD
  solo en 127.0.0.1 (captura 22).

### V5 — Fuga de información en los errores · Media

- **Fuente → sumidero.** Manejador de errores: `res.json({ error: err.message, pila: err.stack })`.
- **Evidencia / explotación.** Un error de BD devuelve al cliente la pila con rutas del servidor
  (`error-web-mariadb-host-no-permitido.png`; `exploits-antes.txt`, bloque V5).
- **Severidad.** Media: facilita el reconocimiento al atacante.
- **Corrección.** El manejador registra el error en el servidor y devuelve solo un mensaje genérico (400/413/500).
- **Verificación.** Test `V5 fuga de información`; `exploits-despues.txt` ya no trae `pila`.

### V6 — CORS permisivo con credenciales · Media

- **Fuente → sumidero.** Middleware con `Access-Control-Allow-Origin: *` y `Allow-Credentials: true`.
- **Evidencia / explotación.** `curl -H "Origin: https://evil.example" .../api/clases` devuelve `Allow-Origin: *`
  (`exploits-antes.txt`, bloque V6). Combinación insegura.
- **Severidad.** Media.
- **Corrección.** Se elimina el CORS permisivo: el front se sirve en el **mismo origen** que la API (Nginx reenvía
  `/api/`), así que no hacen falta cabeceras cruzadas.
- **Verificación.** Test `V6 CORS`; `exploits-despues.txt`: *(sin cabeceras CORS)*.

### V10 — Token en `localStorage` · Media

- **Fuente → sumidero.** `web/app.js`: `localStorage.setItem('token', …)`; "Salir" solo recargaba.
- **Evidencia / explotación.** Cualquier XSS (V4/V11) podía leer el token de `localStorage` y secuestrar la sesión.
- **Severidad.** Media (amplifica a los XSS).
- **Corrección.** Commit *"fix(web): V10 token solo en memoria y V11…"*: el token vive en una variable en memoria;
  "Salir" lo borra y al recargar hay que volver a entrar.
- **Verificación.** Revisión del código; ya no hay `localStorage` en `web/app.js`.

### V11 — XSS en el front por `innerHTML` · Media

- **Fuente → sumidero.** `tr.innerHTML = '<td>' + c.nombre + …` con datos de la API.
- **Evidencia / explotación.** Un nombre de clase con HTML (que un admin podría introducir) se ejecutaría en el
  navegador de los clientes (XSS almacenado de segundo orden).
- **Severidad.** Media.
- **Corrección.** La tabla se construye con `createElement`/`textContent` y los eventos con `addEventListener` (sin
  `onclick=""`). Al no haber JS en línea, la **CSP** de Nginx pasa a `script-src 'self'` (sin `'unsafe-inline'`).
- **Verificación.** Revisión del código; Semgrep ya no marca `insecure-innerhtml` ni `insecure-document-method`.

### V12 — Sin límite de intentos ni política de contraseñas · Media

- **Fuente → sumidero.** `/api/login` sin límite; registro sin exigir fortaleza.
- **Evidencia / explotación.** Fuerza bruta directa contra la API; contraseñas como `123456`.
- **Severidad.** Media.
- **Corrección.** En Nginx, `limit_req` a 5/min en `/api/login` (429). En la API, límite en memoria por email (5 por
  5 min) por si alguien alcanza la API sin pasar por el proxy, y mínimo de 8 caracteres en el registro.
- **Verificación.** Test `V12 fuerza bruta`; captura 31 (8 logins → 429 en Nginx).

### V13 — Sin validación de entrada · Media

- **Fuente → sumidero.** `email`, `nombre`, `clase_id` entran sin validar.
- **Evidencia / explotación.** `POST /api/registro {"email":"esto-no-es-un-email"}` → 201 (`exploits-antes.txt`).
- **Severidad.** Media.
- **Corrección.** Registro valida formato de email y longitud; `/api/reservar` exige `clase_id` entero positivo.
- **Verificación.** Tests `V13` (email y clase_id); `exploits-despues.txt`: *Email no válido* (400).

### V14 — Sin cabeceras de seguridad · Media

- **Fuente → sumidero.** Respuestas sin HSTS/CSP/X-Frame-Options…; `X-Powered-By: Express`.
- **Corrección.** Nginx añade HSTS, CSP, X-Frame-Options DENY, nosniff, Referrer-Policy y Permissions-Policy
  (`infra/web/nginx-gymnebula.conf`); la API hace `app.disable('x-powered-by')` y Nginx oculta la cabecera.
- **Verificación.** Captura 25 y 31 (cabeceras presentes, sin versión ni `X-Powered-By`).

### V17 — Credenciales publicadas en el README · Media

- **Fuente → sumidero.** `api/README.md` publicaba `marta@demo.cloud / Gest2026 (admin)`.
- **Evidencia / explotación.** Cualquiera que leyera el repo tenía las credenciales de administración
  (`exploits-antes.txt`, bloque V17: la línea aparece en el README).
- **Corrección.** Commit *"fix(docs): V17 el README deja de publicar las credenciales de prueba"*. Las contraseñas
  de los usuarios de laboratorio no se publican; se indica que en producción se forzaría un cambio en el primer acceso.
- **Verificación.** `exploits-despues.txt`: *(el README ya no publica credenciales)*.

---

## 4. Falsos positivos

El análisis estático deja 3 avisos tras la corrección (`evidencias/semgrep-despues.txt`); los tres son falsos
positivos y se justifican (el enunciado penaliza "todo en verde mágico", así que se explican en vez de ocultarse):

| Aviso | Por qué es falso positivo |
|---|---|
| `express-check-csurf-middleware-usage` (falta CSRF) | La API es **sin estado** y autentica con un token **Bearer** en la cabecera, no con cookies. Sin cookies de sesión no hay CSRF clásico: una web de terceros no puede hacer que el navegador adjunte el token automáticamente. Añadir `csurf` no aportaría nada. |
| `raw-html-format` (XSS en el diploma) | La regla detecta una cadena HTML construida con una variable, pero `texto` **ya se escapa** con `escapar()` antes de concatenarse (corrección de V3/V4). El test `V4` lo confirma. |
| `javascript-prompt` (uso de `prompt()`) | Aviso de estilo, no de seguridad. `prompt()` se usa para pedir el texto del diploma en el front; es una interacción legítima con el usuario. |

---

## 5. Remediación: resumen

- **Corregidas y verificadas (fáciles):** V1–V14, V16, V17 (lógica de la app, dependencias, front, configuración).
- **Corregida por diseño/despliegue:** V15 (escuchas acotadas), V14 (cabeceras en Nginx).
- **Propuestas (no cubiertas al 100 %, justificadas):**
  - **Reseteo forzado de contraseñas heredadas.** scrypt protege las nuevas y migra las antiguas al iniciar sesión,
    pero una contraseña débil heredada (p. ej. `123456`) sigue siendo débil hasta que el usuario entre. Lo ideal es
    forzar un cambio en el primer acceso; no se implementa para no romper la demo del laboratorio.
  - **Revocación de JWT.** Con tokens de 8 h no hay lista de revocación; para logout inmediato o baja de un usuario
    haría falta una lista negra o tokens de refresco. Propuesto.
  - **CSRF/estado:** si en el futuro se usaran cookies de sesión, habría que añadir protección CSRF.

## 6. Verificación global

| Comprobación | Antes | Después |
|---|---|---|
| Tests Jest (`npm test`) | 7 de seguridad en `test.failing` (describían el fallo) | **46 en verde**, 4 de BD saltados sin MySQL (todos en verde con `npm run test:bd`) |
| `npm audit --omit=dev` | 11 (2 críticas, 5 altas, 4 bajas) | **0** |
| Semgrep | 8 hallazgos (SSTI, XSS, innerHTML, secreto…) | **3**, todos falsos positivos justificados |
| `auditoria-exploits.sh` | V1–V6, V9, V13, V17 se explotan | todos **fallan** (ver `exploits-despues.txt`) |

Cobertura de los tests de `app.js`: **100 % de líneas y funciones, 90 % de ramas**. Lo que **no** cubren: el
comportamiento con MariaDB real (lo cubren los tests `test:bd`), la configuración de Nginx/nftables (se valida con
`nginx -t`, `nft -c` y los scripts de `infra/pruebas/`) y el front (revisión manual). Detalle en `docs/TESTS.md`.

## 7. Referencias

- Fork con las correcciones: https://github.com/sxrtz/findeval-gymnebula (rama `main`).
- Estado vulnerable para reproducir los exploits: rama `auditoria-base`.
- Commits de corrección (por asunto): `fix(api): corrige V1,V2,V3,V4,V5,V6,V7,V9,V12,V13,V14…`,
  `fix(infra): V8 secretos fuera del código…`, `fix(api): V16 actualiza dependencias…`,
  `fix(web): V10 token solo en memoria y V11…`, `fix(docs): V17 el README deja de publicar…`.
- Evidencias: carpeta `docs/evidencias/`. Inventario completo de vulnerabilidades: `docs/VULNERABILIDADES.md`.
