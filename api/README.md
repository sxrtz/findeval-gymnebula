# GymNebula — reservas de clases del gimnasio

> **Material de laboratorio para la práctica de fin de evaluación (Módulo 5023).** Contiene
> vulnerabilidades **deliberadas**. Ejecutar SOLO en `localhost`/redes del laboratorio.
> Nunca desplegarlo en producción ni usarlo fuera de clase.

## Qué es esto

GymNebula: la web con la que los socios de un gimnasio consultan y reservan clases. Arquitectura
**de dos capas**:

```
Navegador ──► Nginx (estáticos + proxy) ──► API Node/Express (:3000, solo interna) ──► MySQL
```

- **Front (`web/`)**: SPA ligera (HTML/CSS/JS servida como estáticos; no hace falta compilar nada).
- **API (`api/`)**: REST con autenticación por **JWT** en cabecera `Authorization: Bearer`.
- Sin API key de terceros ni pasarela: lo pago va aparte (otro proveedor).

## Stack

| Pieza | Tecnología |
|---|---|
| API | Node.js + Express + mysql2 + ejs |
| Front | SPA estática (fetch) |
| BD | MariaDB / MySQL 8 |

## Puesta en marcha (entorno de desarrollo)

```powershell
cd api
npm install
# importar la BD:
C:\xampp\mysql\bin\mysql.exe -u root < setup.sql
C:\xampp\mysql\bin\mysql.exe -u root < setup-usuario.sql   # usuario de BD de la API
npm start        # API en http://localhost:3000
# el front: servir la carpeta web/ con el servidor que toque (Apache/Nginx/… en el despliegue del trabajo)
```

Usuarios de prueba: los crea `setup.sql` (solo para el laboratorio). Sus contraseñas **no se
publican aquí** (V17): se facilitan por un canal aparte. En un entorno real se forzaría un cambio
de contraseña en el primer inicio de sesión.

## Superficie de la API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/salud` | Comprobación de vida |
| POST | `/api/registro` | Registro de cliente nuevo |
| POST | `/api/login` | Login (devuelve JWT) |
| GET | `/api/clases` | Catálogo de clases |
| POST | `/api/reservar` | Reservar una clase (auth) |
| GET | `/api/reservas/:id` | Detalle de una reserva (auth) |
| GET | `/api/diploma?texto=` | Diploma personalizado (HTML) |
| GET | `/api/admin/ingresos` | Métricas internas (auth) |

## Notas técnicas

- La API NO incluye tests, docker-compose ni scripts de despliegue: eso lo decide cada equipo
  en el trabajo (realismo: tal y como está la empresa).
- El front guarda el token del navegador para que el socio no vuelva a hacer login en cada visita.
- La API vive en el host que toque según el despliegue: en el arranque por defecto escucha en
  `localhost:3000`.

## Cambios del fork (práctica)

- La app está en `app.js` (`crearApp`) y el arranque en `server.js`.
- Tests: `npm test` (sin BD) y `npm run test:bd` (con MySQL). Ver `../docs/TESTS.md`.
- Front + proxy: `../deploy/nginx/gymnebula-dev.conf`; el front llama a `/api` en el mismo origen.
- Vulnerabilidades conocidas y aún sin corregir: `../docs/VULNERABILIDADES.md`.
