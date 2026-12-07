// GymNebula — arranque de la API (la app en sí está en app.js)
// Este código contiene vulnerabilidades DELIBERADAS con fines didácticos (práctica de fin de evaluación).
// No desplegar nunca fuera del laboratorio.
const mysql = require('mysql2/promise');
const CONFIG = require('./config');
const { crearApp } = require('./app');

const db = mysql.createPool(CONFIG.DB);
const app = crearApp({ db, config: CONFIG });

app.listen(CONFIG.PUERTO, () => {
  console.log(`gymnebula-api escuchando en http://localhost:${CONFIG.PUERTO}`);
});
