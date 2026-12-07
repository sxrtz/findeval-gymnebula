// Tests unitarios: funciones puras exportadas por app.js, sin HTTP ni BD.
const { HASH, asyncHandler } = require('../../app');

describe('HASH (hash de contraseñas)', () => {
  test('devuelve el MD5 hexadecimal que espera setup.sql', () => {
    // MD5('123456') es el valor que inserta setup.sql para lucia y pablo
    expect(HASH('123456')).toBe('e10adc3949ba59abbe56e057f20f883e');
  });

  test('es determinista y convierte la entrada a texto', () => {
    expect(HASH(123456)).toBe(HASH('123456'));
    expect(HASH('a')).not.toBe(HASH('b'));
  });
});

describe('asyncHandler', () => {
  test('pasa a next() el error de una promesa rechazada', async () => {
    const error = new Error('fallo de BD');
    const next = jest.fn();
    await asyncHandler(async () => { throw error; })({}, {}, next);
    expect(next).toHaveBeenCalledWith(error);
  });

  test('no llama a next() si el handler termina bien', async () => {
    const next = jest.fn();
    const res = { json: jest.fn() };
    await asyncHandler(async (req, r) => r.json({ ok: true }))({}, res, next);
    expect(res.json).toHaveBeenCalledWith({ ok: true });
    expect(next).not.toHaveBeenCalled();
  });
});
