// Front de GymNebula — SPA ligera que consume la API.
// Mismo origen: Nginx sirve este front y reenvía /api/ a la API interna (que no se expone).
// Endurecido tras la auditoría: sin HTML en línea (V11) y sin token en localStorage (V10).
const API = '';

// (V10) El token vive solo en memoria. No se guarda en localStorage, así que un XSS no puede
// robarlo de ahí y al recargar la página hay que volver a entrar (no queda sesión persistente).
let TOKEN = null;
let NOMBRE = '';

function msg(t) { document.getElementById('msg').textContent = t; }

async function pedir(url, opciones) {
  const r = await fetch(url, opciones);
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(cuerpo.error || ('Error ' + r.status));
  return cuerpo;
}

function cabecera() { return TOKEN ? { 'Authorization': 'Bearer ' + TOKEN } : {}; }

async function entrar() {
  try {
    const datos = await pedir(API + '/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: document.getElementById('email').value, password: document.getElementById('pass').value })
    });
    TOKEN = datos.token;
    NOMBRE = datos.usuario.nombre;
    await mostrarApp();
  } catch (e) { msg(e.message); }
}

async function crear() {
  try {
    await pedir(API + '/api/registro', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('email').value,
        password: document.getElementById('pass').value,
        nombre: document.getElementById('nombre').value
      })
    });
    msg('Cuenta creada. Ahora pulsa Entrar.');
  } catch (e) { msg(e.message); }
}

function salir() {
  TOKEN = null; NOMBRE = '';
  document.getElementById('zona-app').hidden = true;
  document.getElementById('zona-login').hidden = false;
  msg('Sesión cerrada.');
}

async function mostrarApp() {
  document.getElementById('zona-login').hidden = true;
  document.getElementById('zona-app').hidden = false;
  document.getElementById('hola').textContent = 'Hola, ' + NOMBRE;
  const clases = await pedir(API + '/api/clases');
  const tb = document.querySelector('#tabla-clases tbody');
  tb.textContent = '';
  for (const c of clases) {
    // (V11) Se construye la fila con textContent, no con innerHTML: los datos nunca se interpretan
    // como HTML, así que un nombre de clase con <script> aparecería como texto, no se ejecutaría.
    const tr = document.createElement('tr');
    for (const valor of [c.nombre, c.horario, c.plazas_libres + '/' + c.aforo]) {
      const td = document.createElement('td');
      td.textContent = valor;
      tr.appendChild(td);
    }
    const tdBtn = document.createElement('td');
    const btn = document.createElement('button');
    btn.textContent = 'Reservar';
    btn.addEventListener('click', () => reservar(c.id));
    tdBtn.appendChild(btn);
    tr.appendChild(tdBtn);
    tb.appendChild(tr);
  }
}

async function reservar(id) {
  try {
    const r = await pedir(API + '/api/reservar', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecera() },
      body: JSON.stringify({ clase_id: id })
    });
    msg('Reserva ' + r.id + ' creada');
    mostrarApp();
  } catch (e) { msg(e.message); }
}

async function ver_reserva() {
  try {
    const id = document.getElementById('reserva-id').value;
    const r = await pedir(API + '/api/reservas/' + encodeURIComponent(id), { headers: cabecera() });
    document.getElementById('reserva-out').textContent = JSON.stringify(r, null, 2);
  } catch (e) { document.getElementById('reserva-out').textContent = e.message; }
}

function diploma() {
  const t = prompt('Texto del diploma');
  if (t) window.open(API + '/api/diploma?texto=' + encodeURIComponent(t), '_blank');
}

async function ingresos() {
  try {
    const r = await pedir(API + '/api/admin/ingresos', { headers: cabecera() });
    msg(JSON.stringify(r));
  } catch (e) { msg(e.message); }
}

// (V11) Los eventos se enganchan aquí, no con onclick="" en el HTML.
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-entrar').addEventListener('click', entrar);
  document.getElementById('btn-crear').addEventListener('click', crear);
  document.getElementById('btn-ver-reserva').addEventListener('click', ver_reserva);
  document.getElementById('btn-salir').addEventListener('click', salir);
  document.getElementById('link-diploma').addEventListener('click', (e) => { e.preventDefault(); diploma(); });
  document.getElementById('link-ingresos').addEventListener('click', (e) => { e.preventDefault(); ingresos(); });
});
