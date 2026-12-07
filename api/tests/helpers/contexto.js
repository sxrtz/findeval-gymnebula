// Utilidades comunes de los tests: config de pruebas, BD simulada y tokens.
const jwt = require('jsonwebtoken');
const { crearApp, HASH } = require('../../app');

const CONFIG_TEST = { JWT_SECRET: 'secreto-solo-para-tests', PUERTO: 0 };

// BD simulada: db.query es un jest.fn(); cada test define qué devuelve.
// mysql2/promise devuelve [filas, campos], así que se imita ese formato.
function crearBdFalsa() {
  return { query: jest.fn() };
}
const filas = f => [f, []];

function crearAppTest(db = crearBdFalsa()) {
  return { app: crearApp({ db, config: CONFIG_TEST }), db };
}

function token(payload, opciones = { expiresIn: '1h' }, secreto = CONFIG_TEST.JWT_SECRET) {
  return jwt.sign(payload, secreto, opciones);
}

const LUCIA = { sub: 1, email: 'lucia@demo.cloud', nombre: 'Lucía Ferrer', role: 'cliente' };
const MARTA = { sub: 2, email: 'marta@demo.cloud', nombre: 'Marta Ibáñez', role: 'admin' };

module.exports = { CONFIG_TEST, crearApp, crearBdFalsa, filas, crearAppTest, token, LUCIA, MARTA, HASH };
