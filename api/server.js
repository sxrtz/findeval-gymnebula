// GymNebula — arranque de la API (la app en sí está en app.js)
// Este código contiene vulnerabilidades DELIBERADAS con fines didácticos (práctica de fin de evaluación).
// No desplegar nunca fuera del laboratorio.
const mysql = require('mysql2/promise');
const CONFIG = require('./config');
const { crearApp } = require('./app');

const db = mysql.createPool(CONFIG.DB);

// Por defecto (desarrollo) se comporta como siempre: todas las rutas en el puerto 3000.
// En producción (variables del servicio systemd) se separan en dos escuchas:
//  - API pública  en API_HOST:PUERTO (la IP interna, solo para Nginx de web), SIN /api/admin
//  - API de admin en 127.0.0.1:ADMIN_PUERTO, solo accesible desde la propia app (panel de gestión)
const HOST = process.env.API_HOST || undefined;   // undefined = todas las interfaces
const PUERTO = Number(process.env.API_PUERTO || CONFIG.PUERTO);

if (process.env.SEPARAR_ADMIN === '1') {
  const ADMIN_PUERTO = Number(process.env.ADMIN_PUERTO || 3001);
  crearApp({ db, config: CONFIG, rutas: 'publicas' }).listen(PUERTO, HOST, () => {
    console.log(`gymnebula-api (pública) escuchando en ${HOST || '*'}:${PUERTO}`);
  });
  crearApp({ db, config: CONFIG, rutas: 'admin' }).listen(ADMIN_PUERTO, '127.0.0.1', () => {
    console.log(`gymnebula-api (admin) escuchando en 127.0.0.1:${ADMIN_PUERTO}`);
  });
} else {
  crearApp({ db, config: CONFIG }).listen(PUERTO, HOST, () => {
    console.log(`gymnebula-api escuchando en http://localhost:${PUERTO}`);
  });
}
