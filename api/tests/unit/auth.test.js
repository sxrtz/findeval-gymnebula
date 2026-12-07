// Tests unitarios del middleware de autenticación (aislado con una BD simulada que no se usa).
const request = require('supertest');
const { crearAppTest, token, LUCIA, MARTA } = require('../helpers/contexto');

describe('autenticación JWT (ruta protegida /api/admin/ingresos)', () => {
  const { app } = crearAppTest();

  test('sin cabecera Authorization -> 401', async () => {
    const r = await request(app).get('/api/admin/ingresos');
    expect(r.status).toBe(401);
    expect(r.body.error).toMatch(/token/i);
  });

  test('cabecera sin el prefijo Bearer -> 401', async () => {
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', token(MARTA));
    expect(r.status).toBe(401);
  });

  test('token mal formado -> 401 (no 500)', async () => {
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', 'Bearer basura');
    expect(r.status).toBe(401);
  });

  test('token firmado con otro secreto -> 401', async () => {
    const t = token(MARTA, { expiresIn: '1h' }, 'otro-secreto');
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', 'Bearer ' + t);
    expect(r.status).toBe(401);
  });

  test('token caducado -> 401', async () => {
    const t = token({ ...MARTA, exp: Math.floor(Date.now() / 1000) - 60 }, {});
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', 'Bearer ' + t);
    expect(r.status).toBe(401);
  });

  test('token válido de cliente -> 403 en una ruta de admin', async () => {
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', 'Bearer ' + token(LUCIA));
    expect(r.status).toBe(403);
  });

  test('token válido de admin -> 200', async () => {
    const r = await request(app).get('/api/admin/ingresos').set('Authorization', 'Bearer ' + token(MARTA));
    expect(r.status).toBe(200);
    expect(r.body).toHaveProperty('cuotas');
  });
});
