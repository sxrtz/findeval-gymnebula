// Tests de integración con MySQL/MariaDB REAL (setup.sql + setup-usuario.sql cargados).
// Se saltan salvo que se pida:  TEST_BD=1 npm run test:bd
// Conexión: la de config.js, sobreescribible con TEST_BD_HOST / TEST_BD_PORT.
// Ojo: insertan filas (un usuario y una reserva de prueba) en la BD indicada.
const request = require('supertest');
const mysql = require('mysql2/promise');
const CONFIG = require('../../config');
const { crearApp } = require('../../app');

const activo = process.env.TEST_BD === '1';
const describeBd = activo ? describe : describe.skip;

describeBd('API + MySQL real', () => {
  let db, app;

  beforeAll(() => {
    db = mysql.createPool({
      ...CONFIG.DB,
      host: process.env.TEST_BD_HOST || CONFIG.DB.host,
      port: Number(process.env.TEST_BD_PORT || 3306),
    });
    app = crearApp({ db, config: CONFIG });
  });
  afterAll(() => db.end());

  test('el catálogo trae las 4 clases de setup.sql', async () => {
    const r = await request(app).get('/api/clases');
    expect(r.status).toBe(200);
    expect(r.body.map(c => c.nombre).sort()).toEqual(['Crossfit', 'Pilates', 'Spinning', 'Yoga']);
  });

  test('login con un usuario de prueba de setup.sql', async () => {
    const r = await request(app).post('/api/login').send({ email: 'lucia@demo.cloud', password: '123456' });
    expect(r.status).toBe(200);
    expect(r.body.usuario.role).toBe('cliente');
  });

  test('flujo completo: registro -> login -> reservar -> consultar la reserva', async () => {
    const email = `test-${Date.now()}@demo.cloud`;
    expect((await request(app).post('/api/registro')
      .send({ email, password: 'clave-test', nombre: 'Test' })).status).toBe(201);

    const login = await request(app).post('/api/login').send({ email, password: 'clave-test' });
    expect(login.status).toBe(200);
    const auth = 'Bearer ' + login.body.token;

    const reserva = await request(app).post('/api/reservar').set('Authorization', auth).send({ clase_id: 2 });
    expect(reserva.status).toBe(201);

    const detalle = await request(app).get('/api/reservas/' + reserva.body.id).set('Authorization', auth);
    expect(detalle.status).toBe(200);
    expect(detalle.body).toMatchObject({ clase_id: 2, nombre: 'Yoga', email });
  });

  test('registrar dos veces el mismo email -> 409', async () => {
    const r = await request(app).post('/api/registro').send({ email: 'lucia@demo.cloud', password: 'ClaveSegura1' });
    expect(r.status).toBe(409);
  });
});
