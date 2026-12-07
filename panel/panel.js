// Panel de administración de GymNebula (se sirve en app, red de gestión, con certificado de cliente).
// Sin manejadores inline (permite una CSP estricta) y con el token solo en memoria de la pestaña.
let token = null;

const $ = id => document.getElementById(id);
const msg = t => { $('msg').textContent = t; };

async function pedir(url, opciones = {}) {
  const r = await fetch(url, opciones);
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(cuerpo.error || ('Error ' + r.status));
  return cuerpo;
}

$('form-login').addEventListener('submit', async ev => {
  ev.preventDefault();
  try {
    const datos = await pedir('/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('email').value, password: $('pass').value })
    });
    if (datos.usuario.role !== 'admin') throw new Error('Esta cuenta no es de administración');
    token = datos.token;
    $('form-login').hidden = true;
    $('zona-admin').hidden = false;
    $('hola').textContent = 'Hola, ' + datos.usuario.nombre;
    msg('');
  } catch (e) { msg(e.message); }
});

$('btn-ingresos').addEventListener('click', async () => {
  try {
    const r = await pedir('/api/admin/ingresos', { headers: { Authorization: 'Bearer ' + token } });
    $('salida').textContent = JSON.stringify(r, null, 2);
  } catch (e) { msg(e.message); }
});

$('btn-salir').addEventListener('click', () => {
  token = null;
  location.reload();
});
