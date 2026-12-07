// Tests de SEGURIDAD (regresión). Describen el comportamiento SEGURO ya implementado tras la
// auditoría: cada uno comprueba que una vulnerabilidad (Vn de docs/informe.md) está corregida.
// Si alguien reintroduce el fallo, el test correspondiente se pondrá en rojo.
const request = require('supertest');
const { crearAppTest, crearApp, filas, token, LUCIA, CONFIG_TEST, HASH } = require('./helpers/contexto');

let app, db;
beforeEach(() => ({ app, db } = crearAppTest()));

describe('vulnerabilidades corregidas (regresión)', () => {
  test('V1 mass assignment: el registro ignora el campo role', async () => {
    db.query.mockResolvedValueOnce(filas([])).mockResolvedValueOnce(filas({ insertId: 9 }));
    await request(app).post('/api/registro').send({ email: 'x@x.com', password: 'ClaveSegura1', role: 'admin' });
    expect(db.query.mock.calls[1][1][3]).toBe('cliente');
  });

  test('V2 IDOR: un cliente no puede ver la reserva de otro usuario', async () => {
    db.query.mockResolvedValueOnce(filas([{ id: 3, usuario_id: 3, email: 'pablo@demo.cloud' }]));
    const r = await request(app).get('/api/reservas/3').set('Authorization', 'Bearer ' + token(LUCIA));
    expect([403, 404]).toContain(r.status);
    expect(JSON.stringify(r.body)).not.toContain('pablo@demo.cloud');
  });

  test('V3 SSTI: el diploma no ejecuta etiquetas EJS del usuario', async () => {
    const r = await request(app).get('/api/diploma').query({ texto: '<%= 7*7 %>' });
    expect(r.text).not.toContain('Diploma 49');
  });

  test('V4 XSS reflejado: el diploma escapa el HTML del usuario', async () => {
    const r = await request(app).get('/api/diploma').query({ texto: '<script>alert(1)</script>' });
    expect(r.text).not.toContain('<script>alert(1)</script>');
    expect(r.text).toContain('&lt;script&gt;');
  });

  test('V5 fuga de información: los errores no devuelven la pila al cliente', async () => {
    db.query.mockRejectedValueOnce(new Error('fallo interno'));
    const r = await request(app).get('/api/clases');
    expect(r.status).toBe(500);
    expect(r.body.pila).toBeUndefined();
    expect(JSON.stringify(r.body)).not.toContain('fallo interno');
  });

  test('V6 CORS: no se devuelve Access-Control-Allow-Origin: *', async () => {
    const r = await request(app).get('/api/salud').set('Origin', 'https://evil.example');
    expect(r.headers['access-control-allow-origin']).not.toBe('*');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('V7 hash: la contraseña nueva se guarda con scrypt, no en MD5', async () => {
    db.query.mockResolvedValueOnce(filas([])).mockResolvedValueOnce(filas({ insertId: 9 }));
    await request(app).post('/api/registro').send({ email: 'x@x.com', password: 'ClaveSegura1' });
    const guardada = db.query.mock.calls[1][1][1];
    expect(guardada).toMatch(/^scrypt\$/);
    expect(guardada).not.toBe(HASH('ClaveSegura1'));
  });

  test('V9 JWT: no se acepta un token con alg "none"', async () => {
    // token sin firma (alg none), que un verificador laxo aceptaría
    const h = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url');
    const p = Buffer.from('{"sub":1,"role":"admin"}').toString('base64url');
    const r = await request(app).get('/api/reservas/1').set('Authorization', `Bearer ${h}.${p}.`);
    expect(r.status).toBe(401);
  });

  test('V12 fuerza bruta: la API corta tras varios intentos de login (429)', async () => {
    db.query.mockResolvedValue(filas([]));   // siempre "usuario no existe" -> 401
    let ultimo = 0;
    for (let i = 0; i < 7; i++) {
      ultimo = (await request(app).post('/api/login').send({ email: 'v@v.com', password: 'x' })).status;
    }
    expect(ultimo).toBe(429);
  });

  test('V13 validación: clase_id no numérico se rechaza con 400', async () => {
    const r = await request(app).post('/api/reservar')
      .set('Authorization', 'Bearer ' + token(LUCIA)).send({ clase_id: 'abc' });
    expect(r.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('contraseñas heredadas (MD5) siguen funcionando y se actualizan', () => {
  test('un usuario con hash MD5 puede entrar (compatibilidad) y se re-hashea a scrypt', async () => {
    const db2 = { query: jest.fn() };
    db2.query
      .mockResolvedValueOnce(filas([{ id: 1, email: 'lucia@demo.cloud', nombre: 'Lucía', role: 'cliente', password: HASH('123456') }]))
      .mockResolvedValueOnce(filas({ affectedRows: 1 }));   // el UPDATE del re-hasheo
    const app2 = crearApp({ db: db2, config: CONFIG_TEST });
    const r = await request(app2).post('/api/login').send({ email: 'lucia@demo.cloud', password: '123456' });
    expect(r.status).toBe(200);
    // se lanza un UPDATE para migrar el hash a scrypt
    await new Promise(res => setImmediate(res));
    const update = db2.query.mock.calls.find(c => /UPDATE usuarios SET password/.test(c[0]));
    expect(update).toBeTruthy();
    expect(update[1][0]).toMatch(/^scrypt\$/);
  });
});
