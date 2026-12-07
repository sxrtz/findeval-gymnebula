// La API pública (la que ve Nginx de web) no expone /api/admin; la de administración solo expone
// login y /api/admin. Así, si comprometen web, no hay ruta de administración a la que llegar.
const request = require('supertest');
const { crearApp } = require('../../app');
const { CONFIG_TEST, crearBdFalsa, filas, token, MARTA, HASH } = require('../helpers/contexto');

describe('separación de rutas pública / administración', () => {
  test("rutas 'publicas': /api/admin no existe (404) aunque el token sea de admin", async () => {
    const app = crearApp({ db: crearBdFalsa(), config: CONFIG_TEST, rutas: 'publicas' });
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', 'Bearer ' + token(MARTA));
    expect(r.status).toBe(404);
  });

  test("rutas 'publicas': el resto de la API sigue funcionando", async () => {
    const db = crearBdFalsa();
    db.query.mockResolvedValueOnce(filas([]));
    const app = crearApp({ db, config: CONFIG_TEST, rutas: 'publicas' });
    expect((await request(app).get('/api/clases')).status).toBe(200);
  });

  test("rutas 'admin': las rutas públicas no existen (404)", async () => {
    const app = crearApp({ db: crearBdFalsa(), config: CONFIG_TEST, rutas: 'admin' });
    expect((await request(app).get('/api/clases')).status).toBe(404);
    expect((await request(app).post('/api/registro').send({ email: 'a', password: 'b' })).status).toBe(404);
  });

  test("rutas 'admin': login + ingresos funcionan para un admin", async () => {
    const db = crearBdFalsa();
    db.query.mockResolvedValueOnce(filas([{ id: 2, email: 'marta@demo.cloud', nombre: 'Marta', role: 'admin', password: HASH('Gest2026') }]));
    const app = crearApp({ db, config: CONFIG_TEST, rutas: 'admin' });
    const login = await request(app).post('/api/login').send({ email: 'marta@demo.cloud', password: 'Gest2026' });
    expect(login.status).toBe(200);
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', 'Bearer ' + login.body.token);
    expect(r.status).toBe(200);
  });

  test("rutas 'admin': /api/admin/salud comprueba la BD (200 si responde, 503 sin detalles si no)", async () => {
    const db = crearBdFalsa();
    db.query.mockResolvedValueOnce(filas([{ 1: 1 }])).mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:3306'));
    const app = crearApp({ db, config: CONFIG_TEST, rutas: 'admin' });
    const bien = await request(app).get('/api/admin/salud');
    expect(bien.status).toBe(200);
    expect(bien.body).toEqual({ ok: true, bd: 'ok' });
    const caida = await request(app).get('/api/admin/salud');
    expect(caida.status).toBe(503);
    expect(caida.body).toEqual({ ok: false, bd: 'sin conexión' });
    expect(JSON.stringify(caida.body)).not.toContain('3306');
  });

  test("rutas 'publicas': /api/admin/salud no existe (no se filtra el estado interno hacia web)", async () => {
    const db = crearBdFalsa();
    const app = crearApp({ db, config: CONFIG_TEST, rutas: 'publicas' });
    expect((await request(app).get('/api/admin/salud')).status).toBe(404);
    expect(db.query).not.toHaveBeenCalled();
  });
});
