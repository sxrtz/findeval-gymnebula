# Inventario de vulnerabilidades (pendientes de auditar)

Estas vulnerabilidades son **deliberadas** en el laboratorio y **no se han corregido** en el fork:
primero hay que demostrarlas (explotación con evidencia, solo en localhost / red del laboratorio)
y después corregirlas, cada una en su propio commit. Las que tienen test pendiente están en
`api/tests/seguridad.test.js`.

| Id | Vulnerabilidad | Dónde | Test pendiente |
|---|---|---|---|
| V1 | Mass assignment: el registro acepta `role` del cuerpo (alta como `admin`) | `app.js` `/api/registro` | sí |
| V2 | IDOR: `/api/reservas/:id` devuelve reservas (y email) de otros usuarios | `app.js` `/api/reservas/:id` | sí |
| V3 | SSTI en EJS: el texto del diploma se concatena en la plantilla → ejecución de código en el servidor | `app.js` `/api/diploma` | sí |
| V4 | XSS reflejado en el diploma (HTML sin escapar, y además sin auth) | `app.js` `/api/diploma` | sí |
| V5 | Fuga de información: el middleware de errores devuelve `err.stack` (`pila`) | `app.js` final | sí |
| V6 | CORS `*` junto con `Allow-Credentials: true` | `app.js` primer middleware | sí |
| V7 | Contraseñas en MD5 sin sal | `app.js` `HASH`, `setup.sql` | sí |
| V8 | Secretos en el código: `JWT_SECRET` y contraseña de BD en `config.js` (y en Git) | `config.js`, `setup-usuario.sql` | no |
| V9 | JWT: secreto débil/predecible, 24 h de validez, sin revocación, algoritmo no fijado en `verify` | `app.js` login/auth | no |
| V10 | Token en `localStorage` (robable con cualquier XSS); "Salir" solo recarga y no borra el token | `web/app.js` | no |
| V11 | XSS en el front: `innerHTML` con datos de la API (catálogo de clases) | `web/app.js` `mostrarApp` | no |
| V12 | Sin límite de intentos en `/api/login` (fuerza bruta) ni política de contraseñas (`123456`) | `app.js` | no |
| V13 | Sin validación de entrada (email, nombre, `clase_id` inexistente, reservas duplicadas) | `app.js` | no |
| V14 | Sin cabeceras de seguridad (CSP, HSTS, X-Frame-Options...) ni ocultar `X-Powered-By` | `app.js` / Nginx | no |
| V15 | La API escucha en todas las interfaces (`listen(3000)` sin host), no solo en la red interna | `server.js` | no |
| V16 | Dependencias con CVE conocidos: ejs 3.1.6 (crítico), mysql2 2.3.3 (crítico), jsonwebtoken 8.5.1, express 4.17.1... | `package.json` | no (ver `npm audit`) |
| V17 | Credenciales de prueba triviales publicadas en el README (admin `Gest2026`) | `README.md`, `setup.sql` | no |

## Arreglos ya hechos que NO son de seguridad (solo para que funcione)

| Commit | Arreglo |
|---|---|
| `fix(api): quitar la cabecera '<?php'` | config.js no se podía cargar |
| `fix(api): capturar errores de las rutas async` | un error de BD tumbaba Node (evidencia en `evidencias/`) |
| `fix(api): mover el middleware de errores` | estaba antes de las rutas y no capturaba nada (la fuga V5 se mantiene) |
| `fix(api): responder 401 cuando el JWT es inválido` | daba 500 en vez de 401 |
| `feat(bd): script para crear el usuario de BD` | la API no podía conectar |
| `refactor(api): separar app.js de server.js` | para poder testear |
| `fix(web): llamar a la API por el mismo origen` | el front apuntaba a localhost:3000 |
