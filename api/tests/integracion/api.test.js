// Tests de integración de la capa HTTP: rutas + middlewares + manejo de errores,
// con Supertest y una BD simulada (no hace falta MySQL para ejecutarlos).
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { crearAppTest, filas, token, LUCIA, CONFIG_TEST, HASH } = require('../helpers/contexto');

let app, db;
beforeEach(() => ({ app, db } = crearAppTest()));

describe('GET /api/salud', () => {
  test('responde 200 sin tocar la BD', async () => {
    const r = await request(app).get('/api/salud');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, servicio: 'gymnebula-api' });
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('POST /api/registro', () => {
  test('400 si falta email o password', async () => {
    const r = await request(app).post('/api/registro').send({ email: 'a@b.c' });
    expect(r.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('409 si el email ya existe', async () => {
    db.query.mockResolvedValueOnce(filas([{ id: 1 }]));
    const r = await request(app).post('/api/registro').send({ email: 'lucia@demo.cloud', password: 'ClaveSegura1' });
    expect(r.status).toBe(409);
  });

  test('400 si la contraseña es demasiado corta (política de contraseñas, V12)', async () => {
    const r = await request(app).post('/api/registro').send({ email: 'nuevo@demo.cloud', password: 'corta' });
    expect(r.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('400 si el email no tiene formato válido (V13)', async () => {
    const r = await request(app).post('/api/registro').send({ email: 'esto-no-es-email', password: 'ClaveSegura1' });
    expect(r.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('201 y guarda la contraseña con scrypt (no en claro ni en MD5) y rol cliente', async () => {
    db.query.mockResolvedValueOnce(filas([])).mockResolvedValueOnce(filas({ insertId: 9 }));
    const r = await request(app).post('/api/registro')
      .send({ email: 'nuevo@demo.cloud', password: 'ClaveSegura1', nombre: 'Nuevo' });
    expect(r.status).toBe(201);
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).toMatch(/INSERT INTO usuarios/);
    expect(params[0]).toBe('nuevo@demo.cloud');
    expect(params[1]).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);   // scrypt con sal, no texto ni MD5
    expect(params[1]).not.toContain('ClaveSegura1');
    expect(params[1]).not.toBe(HASH('ClaveSegura1'));
    expect(params[3]).toBe('cliente');
  });

  test('login usa consultas parametrizadas (el email no se concatena en el SQL)', async () => {
    db.query.mockResolvedValueOnce(filas([]));
    const email = "x' OR '1'='1";
    await request(app).post('/api/login').send({ email, password: 'loquesea' });
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).not.toContain(email);
    expect(params).toEqual([email]);
  });
});

describe('POST /api/login', () => {
  const fila = { id: 1, email: 'lucia@demo.cloud', nombre: 'Lucía Ferrer', role: 'cliente', password: HASH('123456') };

  test('401 si el usuario no existe', async () => {
    db.query.mockResolvedValueOnce(filas([]));
    const r = await request(app).post('/api/login').send({ email: 'no@existe', password: 'x' });
    expect(r.status).toBe(401);
  });

  test('401 si la contraseña no coincide', async () => {
    db.query.mockResolvedValueOnce(filas([fila]));
    const r = await request(app).post('/api/login').send({ email: fila.email, password: 'mala' });
    expect(r.status).toBe(401);
  });

  test('200 con un JWT válido y sin devolver el hash de la contraseña', async () => {
    db.query.mockResolvedValueOnce(filas([fila]));
    const r = await request(app).post('/api/login').send({ email: fila.email, password: '123456' });
    expect(r.status).toBe(200);
    expect(r.body.usuario).toEqual({ id: 1, nombre: 'Lucía Ferrer', role: 'cliente' });
    expect(JSON.stringify(r.body)).not.toContain(fila.password);
    const payload = jwt.verify(r.body.token, CONFIG_TEST.JWT_SECRET);
    expect(payload).toMatchObject({ sub: 1, role: 'cliente' });
  });
});

describe('GET /api/clases', () => {
  test('devuelve el catálogo tal cual lo da la BD', async () => {
    const clases = [{ id: 1, nombre: 'Spinning', aforo: 18, plazas_libres: 6, horario: 'Lu/Mi 18:00-19:00' }];
    db.query.mockResolvedValueOnce(filas(clases));
    const r = await request(app).get('/api/clases');
    expect(r.status).toBe(200);
    expect(r.body).toEqual(clases);
  });
});

describe('POST /api/reservar', () => {
  test('401 sin token', async () => {
    const r = await request(app).post('/api/reservar').send({ clase_id: 1 });
    expect(r.status).toBe(401);
    expect(db.query).not.toHaveBeenCalled();
  });

  test('201 y la reserva se crea a nombre del usuario del token', async () => {
    db.query.mockResolvedValueOnce(filas({ insertId: 42 }));
    const r = await request(app).post('/api/reservar')
      .set('Authorization', 'Bearer ' + token(LUCIA)).send({ clase_id: 3, usuario_id: 99 });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: 42 });
    expect(db.query.mock.calls[0][1]).toEqual([1, 3]); // usuario 1 (token), no el 99 del cuerpo
  });
});

describe('GET /api/reservas/:id', () => {
  test('404 si no existe', async () => {
    db.query.mockResolvedValueOnce(filas([]));
    const r = await request(app).get('/api/reservas/999').set('Authorization', 'Bearer ' + token(LUCIA));
    expect(r.status).toBe(404);
  });

  test('200 con la reserva propia', async () => {
    const reserva = { id: 1, clase_id: 1, nombre: 'Spinning', horario: 'x', usuario_id: 1, email: 'lucia@demo.cloud' };
    db.query.mockResolvedValueOnce(filas([reserva]));
    const r = await request(app).get('/api/reservas/1').set('Authorization', 'Bearer ' + token(LUCIA));
    expect(r.status).toBe(200);
    expect(r.body).toEqual(reserva);
  });
});

describe('GET /api/diploma', () => {
  test('genera el HTML con el texto normal', async () => {
    const r = await request(app).get('/api/diploma').query({ texto: 'Lucía' });
    expect(r.status).toBe(200);
    expect(r.type).toBe('text/html');
    expect(r.text).toContain('Diploma Lucía');
  });
});

describe('robustez ante errores', () => {
  test('un fallo de la BD devuelve 500 y la API sigue respondiendo', async () => {
    db.query.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const r1 = await request(app).get('/api/clases');
    expect(r1.status).toBe(500);
    const r2 = await request(app).get('/api/salud');
    expect(r2.status).toBe(200);
  });

  test('JSON mal formado -> 400 (lo captura el middleware de errores)', async () => {
    const r = await request(app).post('/api/login').set('Content-Type', 'application/json').send('{malo');
    expect(r.status).toBe(400);
  });
});
