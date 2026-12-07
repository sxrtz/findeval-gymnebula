// Tests de SEGURIDAD PENDIENTES. Describen el comportamiento SEGURO esperado.
// Hoy la API es vulnerable a propósito (material de la auditoría), así que van
// marcados con test.failing: Jest los da por buenos MIENTRAS FALLEN.
// Cuando se corrija cada vulnerabilidad, Jest avisará de que ese test ya pasa:
// entonces se cambia test.failing por test y queda como test de regresión.
const request = require('supertest');
const { crearAppTest, filas, token, LUCIA } = require('./helpers/contexto');

let app, db;
beforeEach(() => ({ app, db } = crearAppTest()));

describe('vulnerabilidades pendientes de corregir', () => {
  test.failing('V1 mass assignment: el registro ignora el campo role', async () => {
    db.query.mockResolvedValueOnce(filas([])).mockResolvedValueOnce(filas({ insertId: 9 }));
    await request(app).post('/api/registro').send({ email: 'x@x.x', password: 'x', role: 'admin' });
    expect(db.query.mock.calls[1][1][3]).toBe('cliente');
  });

  test.failing('V2 IDOR: un cliente no puede ver la reserva de otro usuario', async () => {
    db.query.mockResolvedValueOnce(filas([{ id: 3, usuario_id: 3, email: 'pablo@demo.cloud' }]));
    const r = await request(app).get('/api/reservas/3').set('Authorization', 'Bearer ' + token(LUCIA));
    expect([403, 404]).toContain(r.status);
  });

  test.failing('V3 SSTI: el diploma no ejecuta etiquetas EJS del usuario', async () => {
    const r = await request(app).get('/api/diploma').query({ texto: '<%= 7*7 %>' });
    expect(r.text).not.toContain('Diploma 49');
  });

  test.failing('V4 XSS reflejado: el diploma escapa el HTML del usuario', async () => {
    const r = await request(app).get('/api/diploma').query({ texto: '<script>alert(1)</script>' });
    expect(r.text).not.toContain('<script>alert(1)</script>');
  });

  test.failing('V5 fuga de información: los errores no devuelven la pila al cliente', async () => {
    db.query.mockRejectedValueOnce(new Error('fallo interno'));
    const r = await request(app).get('/api/clases');
    expect(r.body.pila).toBeUndefined();
  });

  test.failing('V6 CORS: no se permite cualquier origen', async () => {
    const r = await request(app).get('/api/salud').set('Origin', 'https://evil.example');
    expect(r.headers['access-control-allow-origin']).not.toBe('*');
  });

  test.failing('V7 hash débil: la contraseña no se guarda como MD5 sin sal', async () => {
    db.query.mockResolvedValueOnce(filas([])).mockResolvedValueOnce(filas({ insertId: 9 }));
    await request(app).post('/api/registro').send({ email: 'x@x.x', password: '123456' });
    expect(db.query.mock.calls[1][1][1]).not.toBe('e10adc3949ba59abbe56e057f20f883e');
  });
});
