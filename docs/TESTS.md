# Tests de la API GymNebula

Herramientas: **Jest 30** + **Supertest 7**. Todo vive en `api/tests/`.

| Comando (desde `api/`) | Qué ejecuta |
|---|---|
| `npm test` | Unitarios + integración con BD simulada + seguridad pendiente (no necesita MySQL) |
| `npm run test:bd` | Integración contra MySQL/MariaDB real (necesita `setup.sql` y `setup-usuario.sql` cargados) |
| `npm run test:cobertura` | `npm test` con informe de cobertura de `app.js` |

Para poder testear, la app se separó del arranque: `app.js` exporta `crearApp({ db, config })`
y `server.js` solo hace `listen`. Así los tests inyectan una BD simulada y un secreto JWT propio.

## Qué cubre

- **Unitarios** (`tests/unit/`)
  - `HASH`: coincide con el MD5 que inserta `setup.sql`, es determinista.
  - `asyncHandler`: pasa los errores de promesas a `next()` y no interfiere si todo va bien.
  - Middleware JWT: sin token, sin `Bearer`, token basura, firmado con otro secreto, caducado,
    cliente en ruta de admin (403) y admin (200).
- **Integración HTTP con BD simulada** (`tests/integracion/api.test.js`)
  - Todas las rutas: códigos de estado y cuerpo (`/salud`, `/registro` 400/409/201, `/login` 401/200,
    `/clases`, `/reservar` 401/201, `/reservas/:id` 404/200, `/diploma`, `/admin/ingresos`).
  - Que el registro guarda el hash y no la contraseña en claro, y que el login no devuelve el hash.
  - Que la reserva se crea con el usuario del token, no con un `usuario_id` del cuerpo.
  - Que el SQL va parametrizado (el valor no aparece concatenado en la consulta).
  - Robustez: un fallo de BD da 500 y la API sigue viva; JSON mal formado da 400.
- **Integración con MySQL real** (`tests/integracion/bd-real.test.js`, con `TEST_BD=1`)
  - Catálogo de `setup.sql`, login de un usuario de prueba, flujo completo
    registro → login → reservar → consultar, email duplicado → 409.
- **Seguridad pendiente** (`tests/seguridad.test.js`): 7 tests `test.failing` que describen el
  comportamiento seguro (V1–V7 de `VULNERABILIDADES.md`). Hoy fallan a propósito. Al corregir cada
  vulnerabilidad se cambian a `test` y quedan como regresión.

Resultado actual: 40 tests en verde y 4 saltados sin BD (incluye `separacion-admin.test.js`, que comprueba que la API pública no expone `/api/admin` y la de administración solo expone login, `/api/admin` y `/api/admin/salud`, que da 503 sin detalles si la BD no responde); los 4 de BD real también en verde con
MariaDB 10.11. Cobertura de `app.js`: 100 % de líneas y funciones, 90 % de ramas.

## Qué NO cubre

- **El front** (`web/app.js`): no hay tests de navegador (Playwright/Cypress) ni del DOM.
- **Nginx**: ni la configuración ni el proxy `/api`; se comprobó a mano con `curl` a través de :8080.
- **La BD de verdad en `npm test`**: con la BD simulada no se prueban el esquema, las restricciones
  ni el SQL en sí (para eso está `test:bd`, que hay que lanzar aparte).
- **Reglas de negocio que la API no implementa**: no descuenta `plazas_libres`, no comprueba que la
  clase exista ni el aforo, permite reservar dos veces la misma clase. No hay test porque no hay
  comportamiento que probar.
- **Rendimiento y carga** (concurrencia, límites, DoS) y **dependencias vulnerables**
  (eso es `npm audit`, ver `docs/evidencias/npm-audit-inicial.txt`).
- **Seguridad de forma exhaustiva**: los tests `test.failing` solo fijan las vulnerabilidades
  conocidas; no sustituyen a la auditoría (SAST/DAST/pentest manual).
- Que los 100 % de cobertura no significan ausencia de fallos: la cobertura mide líneas ejecutadas,
  no que las aserciones sean suficientes.
