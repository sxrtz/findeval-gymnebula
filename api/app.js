// GymNebula — API de reservas del gimnasio
// Este código contiene vulnerabilidades DELIBERADAS con fines didácticos (práctica de fin de evaluación).
// No desplegar nunca fuera del laboratorio.
const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const ejs = require('ejs');

const HASH = p => crypto.createHash('md5').update(String(p)).digest('hex');

// Express 4 no captura promesas rechazadas: sin esto un fallo de BD tumba el proceso
const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Crea la app Express SIN ponerla a escuchar, para poder probarla con Supertest.
// db: pool de mysql2/promise (o un doble de pruebas con .query); config: el de config.js
// rutas: 'todas' (desarrollo y tests), 'publicas' (lo que ve Nginx de web, SIN /api/admin)
//        o 'admin' (solo login y /api/admin, para el panel que se sirve por la red de gestión)
function crearApp({ db, config, rutas = 'todas' }) {
  const CONFIG = config;
  const app = express();
  const pub = express.Router();   // rutas de la web pública
  const adm = express.Router();   // rutas de administración

  // Política de peticiones cruzadas: el frontend y la API viven en hosts distintos
  app.use((req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.use(express.json({ limit: '10kb' }));

  function auth(req, res, next) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Falta el token de sesión' });
    let payload;
    try {
      payload = jwt.verify(token, CONFIG.JWT_SECRET);
    } catch (e) {
      return res.status(401).json({ error: 'Token inválido o caducado' });
    }
    req.user = payload;
    next();
  }

  app.get('/api/salud', (req, res) => res.json({ ok: true, servicio: 'gymnebula-api' }));

  // Registro de clientes nuevos desde la app
  pub.post('/api/registro', asyncHandler(async (req, res) => {
    const { email, password, nombre, role } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Faltan email o password' });
    const [existe] = await db.query('SELECT id FROM usuarios WHERE email = ?', [email]);
    if (existe.length) return res.status(409).json({ error: 'Ese email ya está registrado' });
    const rolFinal = role || 'cliente';
    await db.query('INSERT INTO usuarios (email, password, nombre, role) VALUES (?,?,?,?)',
      [email, HASH(password), nombre || '', rolFinal]);
    res.status(201).json({ ok: true });
  }));

  app.post('/api/login', asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    const [filas] = await db.query('SELECT id, email, nombre, role, password FROM usuarios WHERE email = ?', [email]);
    const u = filas[0];
    if (!u || u.password !== HASH(password)) return res.status(401).json({ error: 'Credenciales inválidas' });
    const token = jwt.sign({ sub: u.id, email: u.email, nombre: u.nombre, role: u.role },
      CONFIG.JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, usuario: { id: u.id, nombre: u.nombre, role: u.role } });
  }));

  pub.get('/api/clases', asyncHandler(async (req, res) => {
    const [clases] = await db.query('SELECT id, nombre, aforo, plazas_libres, horario FROM clases ORDER BY horario');
    res.json(clases);
  }));

  pub.post('/api/reservar', auth, asyncHandler(async (req, res) => {
    const claseId = Number(req.body && req.body.clase_id);
    const [ok] = await db.query('INSERT INTO reservas (usuario_id, clase_id) VALUES (?,?)', [req.user.sub, claseId]);
    res.status(201).json({ id: ok.insertId });
  }));

  pub.get('/api/reservas/:id', auth, asyncHandler(async (req, res) => {
    const [filas] = await db.query(
      'SELECT r.id, r.clase_id, c.nombre, c.horario, r.usuario_id, u.email FROM reservas r ' +
      'JOIN clases c ON c.id = r.clase_id JOIN usuarios u ON u.id = r.usuario_id WHERE r.id = ?',
      [Number(req.params.id)]
    );
    if (!filas.length) return res.status(404).json({ error: 'Reserva no encontrada' });
    res.json(filas[0]);
  }));

  // Diploma personalizado para la pared del gimnasio
  pub.get('/api/diploma', (req, res) => {
    const texto = String(req.query.texto || '');
    const plantilla = '<h2>Diploma ' + texto + '</h2><p>Emitido por GymNebula</p>';
    res.type('html').send(ejs.render(plantilla, {}));
  });

  // Comprobación de la BD para monitorizar (análisis de fallos): /api/salud solo dice que Node vive,
  // aunque MariaDB esté caída. Va en las rutas de admin, así que solo existe en 127.0.0.1:3001 y en el
  // panel (red de gestión + certificado de cliente); desde web no se ve el estado interno.
  // No devuelve el error de la BD, solo si responde o no.
  adm.get('/api/admin/salud', async (req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ ok: true, bd: 'ok' });
    } catch (e) {
      res.status(503).json({ ok: false, bd: 'sin conexión' });
    }
  });

  adm.get('/api/admin/ingresos', auth, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Requiere administrador' });
    res.json({ mes: 'noviembre', cuotas: 18450, reservasPremium: 214 });
  });

  if (rutas !== 'admin') app.use(pub);
  if (rutas !== 'publicas') app.use(adm);

  // Middleware de errores: Express solo lo usa si va DESPUÉS de las rutas
  // Muestra la pila de errores al cliente para depurar rápido
  app.use((err, req, res, next) => {
    res.status(err.status || 500).json({ error: err.message, pila: err.stack });
  });

  return app;
}

module.exports = { crearApp, HASH, asyncHandler };
