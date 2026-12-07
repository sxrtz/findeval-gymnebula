// GymNebula — API de reservas del gimnasio
// Versión endurecida tras la auditoría. Cada corrección lleva la marca (Vn) del hallazgo
// correspondiente en docs/informe.md. La versión vulnerable original está en la rama
// auditoria-base del fork, para poder reproducir los exploits en la defensa.
const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Hash MD5: solo se conserva para VERIFICAR contraseñas antiguas (la BD trae hashes MD5
// de la migración de 2021). Nunca se usa para guardar contraseñas nuevas.
const HASH = p => crypto.createHash('md5').update(String(p)).digest('hex');

// (V7) Hashing moderno con scrypt y sal por usuario. Formato: scrypt$<salHex>$<hashHex>.
function hashPassword(plain) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(plain), sal, 32);
  return 'scrypt$' + sal.toString('hex') + '$' + h.toString('hex');
}
function iguales(a, b) {   // comparación en tiempo constante
  const ba = Buffer.from(a), bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
function verifyPassword(almacenado, plain) {
  if (typeof almacenado !== 'string') return false;
  if (almacenado.startsWith('scrypt$')) {
    const [, salHex, hashHex] = almacenado.split('$');
    const h = crypto.scryptSync(String(plain), Buffer.from(salHex, 'hex'), 32);
    return iguales(h.toString('hex'), hashHex);
  }
  return iguales(HASH(plain), almacenado);   // compatibilidad con los MD5 antiguos
}
const esLegacy = s => typeof s === 'string' && !s.startsWith('scrypt$');

// (V13) Validaciones de entrada mínimas pero reales.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esEmail = e => typeof e === 'string' && e.length <= 150 && EMAIL_RE.test(e);

// Express 4 no captura promesas rechazadas: sin esto un fallo de BD tumba el proceso
const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Crea la app Express SIN ponerla a escuchar, para poder probarla con Supertest.
// db: pool de mysql2/promise (o un doble de pruebas con .query); config: el de config.js
// rutas: 'todas' (desarrollo y tests), 'publicas' (lo que ve Nginx de web, SIN /api/admin)
//        o 'admin' (solo login y /api/admin, para el panel que se sirve por la red de gestión)
function crearApp({ db, config, rutas = 'todas' }) {
  const CONFIG = config;
  const app = express();
  app.disable('x-powered-by');     // (V14) no anunciar Express
  const pub = express.Router();    // rutas de la web pública
  const adm = express.Router();    // rutas de administración

  // (V6) Sin CORS permisivo. El front se sirve en el MISMO origen que la API (Nginx reenvía
  // /api/ a la API interna), así que no hacen falta cabeceras de peticiones cruzadas. No poner
  // Access-Control-Allow-Origin: * evita que cualquier web lea respuestas con credenciales.

  app.use(express.json({ limit: '10kb' }));

  // (V9) Al verificar el token se fija el algoritmo: así no se acepta un token con "alg":"none"
  // ni un cambio de algoritmo. El secreto viene de una variable de entorno en producción (V8).
  function auth(req, res, next) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Falta el token de sesión' });
    try {
      req.user = jwt.verify(token, CONFIG.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (e) {
      return res.status(401).json({ error: 'Token inválido o caducado' });
    }
    next();
  }

  // (V12) Límite de intentos de login en la propia API (además del de Nginx), por si alguien
  // alcanza la API sin pasar por el proxy. En memoria, por email, ventana de 5 minutos.
  const intentos = new Map();
  const LIMITE = 5, VENTANA = 5 * 60 * 1000;
  function limitarLogin(req, res, next) {
    const clave = String((req.body && req.body.email) || '').toLowerCase();
    const ahora = Date.now();
    const e = intentos.get(clave);
    if (!e || ahora - e.desde > VENTANA) { intentos.set(clave, { n: 1, desde: ahora }); return next(); }
    e.n++;
    if (e.n > LIMITE) return res.status(429).json({ error: 'Demasiados intentos, prueba más tarde' });
    next();
  }

  app.get('/api/salud', (req, res) => res.json({ ok: true, servicio: 'gymnebula-api' }));

  // Registro de clientes nuevos desde la app
  pub.post('/api/registro', asyncHandler(async (req, res) => {
    const { email, password, nombre } = req.body || {};   // (V1) role NO se lee del cuerpo
    if (!email || !password) return res.status(400).json({ error: 'Faltan email o password' });
    if (!esEmail(email)) return res.status(400).json({ error: 'Email no válido' });
    if (String(password).length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' }); // (V12)
    if (nombre && String(nombre).length > 80) return res.status(400).json({ error: 'Nombre demasiado largo' });
    const [existe] = await db.query('SELECT id FROM usuarios WHERE email = ?', [email]);
    if (existe.length) return res.status(409).json({ error: 'Ese email ya está registrado' });
    await db.query('INSERT INTO usuarios (email, password, nombre, role) VALUES (?,?,?,?)',
      [email, hashPassword(password), nombre || '', 'cliente']);   // (V1/V7) rol fijo + scrypt
    res.status(201).json({ ok: true });
  }));

  app.post('/api/login', limitarLogin, asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    const [filas] = await db.query('SELECT id, email, nombre, role, password FROM usuarios WHERE email = ?', [email]);
    const u = filas[0];
    if (!u || !verifyPassword(u.password, password)) return res.status(401).json({ error: 'Credenciales inválidas' });
    // (V7) Si la contraseña estaba en MD5, se re-hashea a scrypt de forma transparente (sin bloquear la respuesta).
    if (esLegacy(u.password)) {
      Promise.resolve(db.query('UPDATE usuarios SET password = ? WHERE id = ?', [hashPassword(password), u.id])).catch(() => {});
    }
    const token = jwt.sign({ sub: u.id, email: u.email, nombre: u.nombre, role: u.role },
      CONFIG.JWT_SECRET, { expiresIn: '8h', algorithm: 'HS256' });   // (V9) caducidad más corta, algoritmo fijo
    res.json({ token, usuario: { id: u.id, nombre: u.nombre, role: u.role } });
  }));

  pub.get('/api/clases', asyncHandler(async (req, res) => {
    const [clases] = await db.query('SELECT id, nombre, aforo, plazas_libres, horario FROM clases ORDER BY horario');
    res.json(clases);
  }));

  pub.post('/api/reservar', auth, asyncHandler(async (req, res) => {
    const claseId = Number(req.body && req.body.clase_id);
    if (!Number.isInteger(claseId) || claseId <= 0) return res.status(400).json({ error: 'clase_id no válido' }); // (V13)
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
    // (V2) Solo el dueño de la reserva (o un admin) puede verla. Se responde 404 para no revelar su existencia.
    if (filas[0].usuario_id !== req.user.sub && req.user.role !== 'admin') {
      return res.status(404).json({ error: 'Reserva no encontrada' });
    }
    res.json(filas[0]);
  }));

  // (V3/V4) Diploma: el texto del usuario se ESCAPA y se inserta como texto, no como plantilla.
  // Ya no se usa EJS, así que desaparece la inyección de plantillas y el XSS reflejado.
  const escapar = s => String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  pub.get('/api/diploma', (req, res) => {
    const texto = escapar(req.query.texto || '');
    res.type('html').send('<h2>Diploma ' + texto + '</h2><p>Emitido por GymNebula</p>');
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

  // (V5) Manejo de errores: nunca se devuelve la pila al cliente. Se registra en el servidor
  // y al cliente solo le llega un mensaje genérico (400 para JSON mal formado, 500 para el resto).
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed' || err.status === 400) {
      return res.status(400).json({ error: 'Petición mal formada' });
    }
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Cuerpo demasiado grande' });
    console.error('[error]', err.stack || err.message);
    res.status(err.status || 500).json({ error: 'Error interno' });
  });

  return app;
}

module.exports = { crearApp, HASH, hashPassword, verifyPassword, asyncHandler };
