/* Gastos F&C — PWA para cargar gastos e ingresos en Google Sheets. */
'use strict';

const VERSION = '1.9.1';

/* ============================ Utilidades ============================ */

const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

const LS = {
  get(k, d) { try { const v = localStorage.getItem('gfc.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('gfc.' + k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } },
};

// Todas las cifras sin decimales y con punto de miles (1.234 €)
const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0, useGrouping: 'always' });
const fmtEUR = n => eur.format(Math.round(Number(n) || 0) || 0);

function hoyStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fmtCorta(s) { // AAAA-MM-DD → DD/MM
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? m[3] + '/' + m[2] : '';
}
function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
function parseImporte(txt) {
  let s = String(txt || '').replace(/[€\s]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer;
function toast(msg, ms = 1800) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function haptic() {
  try { if (navigator.vibrate) navigator.vibrate(25); } catch (e) { /* nada */ }
  // iOS 18+: activar un <input switch> produce vibración háptica
  try { $('.haptic').click(); } catch (e) { /* nada */ }
}

/* ============================ Configuración ============================ */

const CONFIG_POR_DEFECTO = {
  categorias: [
    ['Vivienda', 'Vivienda_y_Servicios', '', '', '🏠', 'grupo', ''],
    ['Alimentación', 'Alimentación', '', '', '🛒', 'grupo', ''],
    ['Transporte', 'Transporte', '', '', '🚇', 'grupo', ''],
    ['Cuidado personal', 'Cuidado_Personal_y_Bienestar', '', '', '🧴', 'grupo', ''],
    ['Educación', 'Educación', '', '', '📚', 'grupo', ''],
    ['Ocio', 'Ocio_y_Entretenimiento', '', '', '🍻', 'grupo', ''],
    ['Viajes', 'Viajes_Eventos_Otros', '', '', '✈️', 'grupo', ''],
    ['Otros', 'Viajes_Eventos_Otros', '', '', '🎲', 'grupo', ''],
    ['Alquiler', 'Vivienda_y_Servicios', 'Alquiler', 'Fijo', '🏠', 'sub', 'Vivienda'],
    ['Servicios', 'Vivienda_y_Servicios', 'Servicios', 'Variable', '💡', 'sub', 'Vivienda'],
    ['Internet y Movil', 'Vivienda_y_Servicios', 'Internet y Movil', 'Fijo', '📱', 'sub', 'Vivienda'],
    ['Suscripciones', 'Vivienda_y_Servicios', 'Suscripciones', 'Fijo', '📺', 'sub', 'Vivienda'],
    ['Impuestos', 'Vivienda_y_Servicios', 'Impuestos', 'Variable', '🧾', 'sub', 'Vivienda'],
    ['Hogar compras y mantenimiento', 'Vivienda_y_Servicios', 'Hogar compras y mantenimiento', 'Variable', '🛋️', 'sub', 'Vivienda'],
    ['Muebles IKEA cuotas', 'Vivienda_y_Servicios', 'Muebles IKEA cuotas', 'Fijo', '🪑', 'sub', 'Vivienda'],
    ['Supermercado', 'Alimentación', 'Supermercado', 'Variable', '🛒', 'sub', 'Alimentación'],
    ['Delivery', 'Alimentación', 'Delivery', 'Variable', '🛵', 'sub', 'Alimentación'],
    ['Transporte público', 'Transporte', 'Transporte público', 'Variable', '🚇', 'sub', 'Transporte'],
    ['Uber,etc', 'Transporte', 'Uber,etc', 'Variable', '🚕', 'sub', 'Transporte'],
    ['Cuidado Personal', 'Cuidado_Personal_y_Bienestar', 'Cuidado Personal', 'Variable', '💇', 'sub', 'Cuidado personal'],
    ['Deporte', 'Cuidado_Personal_y_Bienestar', 'Deporte', 'Fijo', '🏋️', 'sub', 'Cuidado personal'],
    ['Salud', 'Cuidado_Personal_y_Bienestar', 'Salud', 'Variable', '💊', 'sub', 'Cuidado personal'],
    ['Ropa y calzado', 'Cuidado_Personal_y_Bienestar', 'Ropa y calzado', 'Variable', '👕', 'sub', 'Cuidado personal'],
    ['Educación', 'Educación', 'Educación', 'Variable', '📚', 'sub', 'Educación'],
    ['Food & Drinks', 'Ocio_y_Entretenimiento', 'Food & Drinks', 'Variable', '🍻', 'sub', 'Ocio'],
    ['Cafe', 'Ocio_y_Entretenimiento', 'Cafe', 'Variable', '☕', 'sub', 'Ocio'],
    ['Entretenimiento', 'Ocio_y_Entretenimiento', 'Entretenimiento', 'Variable', '🎬', 'sub', 'Ocio'],
    ['Regalos', 'Viajes_Eventos_Otros', 'Regalos', 'Variable', '🎁', 'sub', 'Otros'],
    ['Eventos especiales', 'Viajes_Eventos_Otros', 'Eventos especiales', 'Variable', '🎉', 'sub', 'Otros'],
    ['Otros', 'Viajes_Eventos_Otros', 'Otros', 'Variable', '🎲', 'sub', 'Otros'],
    ['Imprevistos', 'Viajes_Eventos_Otros', 'Imprevistos', 'Variable', '⚠️', 'sub', 'Otros'],
    ['Viajes', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', '✈️', 'oculta', 'Viajes'],
    ...['VNZ 26', 'BLX 26', 'ARG 26', 'LNZ 26', 'FRA 26', 'TFE 26', 'EGP 26', 'ROM 26']
      .map(v => [v, 'Viajes_Eventos_Otros', 'Viajes', 'Variable', '✈️', 'viaje', 'Viajes']),
  ].map(([categoria_app, categoria_excel, subcategoria_excel, fijo_o_variable, icono, mostrar, padre], i) =>
    ({ categoria_app, categoria_excel, subcategoria_excel, fijo_o_variable, icono, mostrar, padre, orden: i + 1 })),
  formasPago: ['Santander', 'Revolut', 'Cash', 'Sabadell', 'Monedas'],
  formasPagoPorPersona: {
    Fran: ['Santander', 'Revolut', 'Cash', 'Sabadell', 'Monedas'],
    Cami: ['Santander', 'Sabadell', 'Cash', 'Revolut'],
  },
  reparto: { 'Alquiler': { fran: 1, cami: 0 }, 'Servicios de Casa': { fran: 1, cami: 0 } },
  pctIngresos: {},
  tiposIngreso: ['Sueldo', 'Paro', 'Extra-freelance', 'Reembolso-devolución', 'Intereses', 'Bizum'],
};

let cfg = LS.get('config', null) || CONFIG_POR_DEFECTO;
let quien = LS.get('quien', null);
let recientes = LS.get('recientes', []); // última lista que vino del servidor

const backend = () => ({ url: LS.get('url', ''), token: LS.get('token', '') });
const configurado = () => !!(backend().url && backend().token);

// Nombres de la versión anterior → subcategoría nueva (para mostrar movimientos viejos)
const ALIAS_CATEGORIAS = {
  'Comida': 'Delivery', 'Salidas': 'Food & Drinks', 'Ropa': 'Ropa y calzado', 'Hogar': 'Hogar compras y mantenimiento',
  'Gym': 'Deporte', 'Viaje': 'Viajes', 'Random': 'Otros', 'Uber/taxi': 'Uber,etc', 'Servicios de Casa': 'Servicios',
  'Subscripciones': 'Suscripciones', 'Celular': 'Internet y Movil', 'IKEA cuotas': 'Muebles IKEA cuotas',
  'Transporte': 'Transporte público',
};
/** Categorías de Config; si la guardada es del formato viejo (sin grupos), usa las de la app. */
function categorias() {
  const c = cfg.categorias || [];
  return c.some(x => x.mostrar === 'grupo') ? c : CONFIG_POR_DEFECTO.categorias;
}
const grupos = () => categorias().filter(c => c.mostrar === 'grupo');
/** Opciones bajo un grupo: subcategorías y, en Viajes, los viajes (el más nuevo primero). */
const subsDe = g => {
  const cs = categorias().filter(c => c.padre === g);
  return cs.filter(c => c.mostrar === 'sub').concat(cs.filter(c => c.mostrar === 'viaje').reverse());
};
const tieneViajes = g => categorias().some(c => c.mostrar === 'viaje' && c.padre === g) || g === 'Viajes';
/** Subcategoría (lo que se guarda) por nombre; nunca devuelve un grupo. */
const catPorNombre = n => {
  const subs = categorias().filter(c => c.mostrar !== 'grupo');
  return subs.find(c => c.categoria_app === n) || subs.find(c => c.categoria_app === ALIAS_CATEGORIAS[n]);
};
const iconoDe = m => m.tipo === 'Movimiento' ? '🔁' : m.tipo === 'Ingreso' ? '💶' : ((catPorNombre(m.categoria_app) || {}).icono || '•');

function repartoDefecto(cat, fecha) {
  if (cfg.reparto && cfg.reparto[cat]) return cfg.reparto[cat];
  const pct = cfg.pctIngresos || {};
  const key = String(fecha || hoyStr()).slice(0, 7);
  if (pct[key]) return pct[key];
  const keys = Object.keys(pct).sort();
  const previas = keys.filter(k => k <= key);
  const k = previas.length ? previas[previas.length - 1] : keys[keys.length - 1];
  return k ? pct[k] : { fran: 0.6, cami: 0.4 };
}

/** Formas de pago del perfil, en su orden (tab Config: orden_fran / orden_cami). */
function formasDe(p) {
  const pp = cfg.formasPagoPorPersona || CONFIG_POR_DEFECTO.formasPagoPorPersona;
  return (pp[p] && pp[p].length ? pp[p] : cfg.formasPago) || [];
}

/* ---------- Cuotas ---------- */
const CUOTAS_MIN = 2, CUOTAS_MAX = 48;

/** Reparte el total en n cuotas en céntimos exactos; el resto de céntimos va a la primera. */
function dividirCuotas(total, n) {
  const cent = Math.round(total * 100);
  const base = Math.floor(cent / n);
  const out = Array(n).fill(base);
  out[0] += cent - base * n;
  return out.map(c => c / 100);
}
/** Mismo día n meses después; si ese mes es más corto, el último día (31/01 + 1 → 28/02). */
function sumarMeses(fechaStr, n) {
  const [y, m, d] = fechaStr.split('-').map(Number);
  const tot = (m - 1) + n, yy = y + Math.floor(tot / 12), mm = tot % 12;
  const fin = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return `${yy}-${String(mm + 1).padStart(2, '0')}-${String(Math.min(d, fin)).padStart(2, '0')}`;
}
const esCuota = m => /-c\d+$/.test(String(m.id || ''));
const grupoCuota = m => String(m.id).replace(/-c\d+$/, '');

/* ============================ API ============================ */

async function api(action, data = {}) {
  const { url, token } = backend();
  if (!url || !token) throw new Error('Falta configurar URL y token (Ajustes)');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // sin preflight CORS
      body: JSON.stringify(Object.assign({ token, action }, data)),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Error del servidor');
    return json.data;
  } finally {
    clearTimeout(timer);
  }
}

async function cargarConfig() {
  const data = await api('bootstrap');
  cfg = data;
  LS.set('config', cfg);
  renderFormEstatico();
  pintarForm();
  return data;
}

/** Crea un viaje (subcategoría de Viajes) en Config y lo deja elegido. */
async function nuevoViaje(elegir) {
  const nombre = (prompt('Nombre del viaje nuevo (ej. PAR 27):') || '').trim();
  if (!nombre) return;
  if (!navigator.onLine) { toast('Necesitas conexión para crear un viaje', 3000); return; }
  toast('Creando viaje…');
  try {
    const data = await api('nuevoViaje', { nombre });
    cfg = data;
    LS.set('config', cfg);
    const nuevo = categorias().find(c => c.mostrar === 'viaje' && c.categoria_app.toUpperCase() === nombre.replace(/\s+/g, ' ').toUpperCase());
    if (nuevo) elegir(nuevo.categoria_app);
    pintarForm();
    toast('Viaje "' + (nuevo ? nuevo.categoria_app : nombre) + '" creado ✓');
  } catch (err) {
    toast('No se pudo crear: ' + err.message, 3500);
  }
}

/* ============================ Formulario ============================ */

let f; // estado del formulario

function nuevoForm(tipo = 'Gasto') {
  const formas = formasDe(quien);
  const recordada = LS.get('forma.' + (quien || 'x'), null);
  const forma = formas.includes(recordada) ? recordada : (formas[0] || '');
  f = {
    id: null, creado_en: null, cargado_por: null,
    tipo,
    importe: '',
    forma_pago: forma,
    personal_o_compartido: LS.get('pc.' + (quien || 'x'), 'Personal'),
    pagado_por: quien || 'Fran',
    pct_fran: 60, repartoManual: false,
    grupo: '',
    categoria_app: '',
    fijo_o_variable: 'Variable',
    cuotas: 3,
    detalle: '',
    fecha: hoyStr(),
    tipo_ingreso: (cfg.tiposIngreso || [])[0] || 'Sueldo',
    desde: LS.get('desde.' + (quien || 'x'), (quien || 'Fran') + ' Santander'),
    hacia: '',
  };
  recalcularReparto();
}

function recalcularReparto() {
  if (f.repartoManual) return;
  const r = repartoDefecto(f.categoria_app, f.fecha);
  f.pct_fran = Math.round((r.fran || 0) * 100);
}

function grupoDe(nombre) {
  const c = catPorNombre(nombre);
  return c ? c.padre : '';
}

// Tipos de ingreso con emoji y los que solo pueden entrar por una cuenta
const EMOJI_INGRESO = { Bizum: '🍺' };
const CUENTA_INGRESO = { Bizum: 'Revolut' };
const txtIngreso = n => n + (EMOJI_INGRESO[n] ? ' ' + EMOJI_INGRESO[n] : '');

function renderFormEstatico() {
  $('#cats').innerHTML = grupos().map(c =>
    `<button type="button" class="cat" data-v="${esc(c.categoria_app)}"><span class="ico">${esc(c.icono)}</span><span class="txt">${esc(c.categoria_app)}</span></button>`).join('');
  $('#tiposIngreso').innerHTML = (cfg.tiposIngreso || []).map(n =>
    `<button type="button" class="chip" data-v="${esc(n)}">${esc(txtIngreso(n))}</button>`).join('');
}

function marcar(contenedor, valor) {
  contenedor.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === valor));
}

function pintarForm() {
  const ingreso = f.tipo === 'Ingreso';
  const mov = f.tipo === 'Movimiento';
  document.body.classList.toggle('modo-ingreso', ingreso);
  document.body.classList.toggle('modo-mov', mov);
  marcar($('#segTipo'), f.tipo);
  $('.solo-gasto').hidden = ingreso || mov;
  $('.solo-ingreso').hidden = !ingreso;
  $('.solo-mov').hidden = !mov;
  $('#formas').hidden = mov;
  if (mov) pintarCuentas();
  $('#importe').value = f.importe;
  // Formas de pago del perfil (+ la del movimiento que se edita, si es de otra persona)
  let formas = formasDe(quien).slice();
  const cuentaFija = ingreso && CUENTA_INGRESO[f.tipo_ingreso];   // ej. Bizum → solo Revolut
  if (cuentaFija) { formas = [cuentaFija]; f.forma_pago = cuentaFija; }
  if (f.forma_pago && !formas.includes(f.forma_pago)) formas.push(f.forma_pago);
  $('#formas').style.setProperty('--n', Math.min(Math.max(formas.length, 1), 5));
  $('#formas').classList.toggle('muchas', formas.length >= 5);
  $('#formas').innerHTML = formas.map(n =>
    `<button type="button" class="chip" data-v="${esc(n)}">${esc(n)}</button>`).join('');
  marcar($('#formas'), f.forma_pago);
  marcar($('#segPC'), f.personal_o_compartido);
  marcar($('#segFV'), f.fijo_o_variable);
  // Cuotas: solo al crear; al editar un gasto normal no se ofrece
  $('#segFV [data-v="Cuotas"]').hidden = !!f.id && f.fijo_o_variable !== 'Cuotas';
  pintarCuotas();
  const comp = f.personal_o_compartido === 'Compartido';
  $('#compartidoBox').hidden = !comp;
  if (!comp) $('#repartoEdit').hidden = true;
  marcar($('#segPagado'), f.pagado_por);
  $('#repartoBtn').textContent = `F ${f.pct_fran}% · C ${100 - f.pct_fran}%`;
  $('#rango').value = f.pct_fran;
  $('#rFran').textContent = f.pct_fran;
  $('#rCami').textContent = 100 - f.pct_fran;

  marcar($('#cats'), f.grupo);
  const subs = f.grupo ? subsDe(f.grupo) : [];
  // Un movimiento viejo con una subcategoría oculta (ej. "Viajes" sin viaje) la sigue mostrando al editarlo
  const actual = catPorNombre(f.categoria_app);
  if (actual && actual.padre === f.grupo && !subs.includes(actual)) subs.unshift(actual);
  const conViajes = f.grupo && tieneViajes(f.grupo);
  $('#subcats').hidden = !subs.length && !conViajes;
  $('#subcats').innerHTML = subs.map(s =>
    `<button type="button" class="chip${s.categoria_app === f.categoria_app ? ' on' : ''}" data-v="${esc(s.categoria_app)}">${s.mostrar === 'viaje' ? '' : esc(s.icono) + ' '}${esc(s.categoria_app)}</button>`).join('')
    + (conViajes ? '<button type="button" class="chip nuevo" data-nuevo="viaje">＋ Nuevo viaje</button>' : '');
  $('#subcats').classList.toggle('falta', !!f.grupo && !f.categoria_app);

  marcar($('#tiposIngreso'), f.tipo_ingreso);
  marcar($('#segRecibe'), f.pagado_por);
  $('#detalle').value = f.detalle;
  $('#detalle').placeholder = ingreso ? 'Detalle (opcional)' : 'Detalle (opcional)';
  $('#fecha').value = f.fecha;
  $('#editando').hidden = !f.id;
  $('#guardar').textContent = f.id ? 'Guardar cambios'
    : (f.tipo === 'Gasto' && f.fijo_o_variable === 'Cuotas' ? `Guardar ${f.cuotas} cuotas` : 'Guardar');
  pintarPerfil();
  sugerencias();
}

/* ---------- Movimientos entre cuentas ---------- */
const transf = () => (cfg && cfg.transferencias) || { cuentas: [], pares: [] };
const destinosDe = desde => transf().cuentas.filter(c => transf().pares.includes(desde + '>' + c));
const duenioCuenta = c => /^Fran /.test(c) ? 'Fran' : /^Cami /.test(c) ? 'Cami' : 'Compartido';
const nombreCuenta = c => c.replace(/^(Fran|Cami) /, '');

/** Botones de cuentas agrupados: primero las tuyas, después las del otro y las compartidas. */
function botonesCuentas(cuentas, elegida) {
  const otro = quien === 'Cami' ? 'Fran' : 'Cami';
  return [quien || 'Fran', otro, 'Compartido'].map(g => {
    const cs = cuentas.filter(c => duenioCuenta(c) === g);
    if (!cs.length) return '';
    return `<div class="cuentas-g"><span class="g">${esc(g)}</span><div class="chips">${cs.map(c =>
      `<button type="button" class="chip${c === elegida ? ' on' : ''}" data-v="${esc(c)}">${esc(g === 'Compartido' ? c.replace(/ compartido$/, '') : nombreCuenta(c))}</button>`).join('')}</div></div>`;
  }).join('');
}

function pintarCuentas() {
  const origenes = transf().cuentas.filter(c => destinosDe(c).length);
  if (!origenes.includes(f.desde)) f.desde = origenes[0] || '';
  const destinos = destinosDe(f.desde);
  if (!destinos.includes(f.hacia)) f.hacia = destinos.length === 1 ? destinos[0] : '';
  $('#movDesde').innerHTML = origenes.length ? botonesCuentas(origenes, f.desde)
    : '<p class="mini">Abrí Ajustes y tocá Actualizar para traer las cuentas.</p>';
  $('#movHacia').innerHTML = botonesCuentas(destinos, f.hacia);
  $('#movHacia').classList.toggle('falta', !f.hacia);
}

function pintarCuotas() {
  const activo = f.tipo === 'Gasto' && f.fijo_o_variable === 'Cuotas' && !f.id;
  $('#cuotasBox').hidden = !activo;
  if (!activo) return;
  $('#cuotasN').textContent = f.cuotas;
  const total = parseImporte(f.importe);
  if (!(total > 0)) { $('#cuotasResumen').textContent = 'Pon el precio total arriba'; return; }
  const partes = dividirCuotas(total, f.cuotas);
  const ultima = sumarMeses(f.fecha, f.cuotas - 1);
  const iguales = partes.every(p => p === partes[partes.length - 1]);
  $('#cuotasResumen').textContent = `${f.cuotas} × ${fmtEUR(partes[partes.length - 1])}${iguales ? '' : ' (1ª ' + fmtEUR(partes[0]) + ')'} · una por mes hasta el ${fmtCorta(ultima)}/${ultima.slice(2, 4)}`;
  if (!f.id) $('#guardar').textContent = `Guardar ${f.cuotas} cuotas`;
}

function pintarPerfil() {
  const p = $('#perfil');
  p.textContent = quien ? quien[0] : '?';
  p.classList.toggle('cami', quien === 'Cami');
  p.setAttribute('aria-label', 'Perfil: ' + (quien || 'sin elegir') + ' (toca para cambiar)');
}

function cambiarPerfil(p) {
  quien = p;
  personaPpto = null;
  LS.set('quien', quien);
  marcar($('#segQuien'), quien);
  if (!f.id) { nuevoForm(f.tipo); }
  pintarForm();
  if (vistaActual === 'movs') renderMovs();
  if (vistaActual === 'resumen') recargarResumen();
  if (vistaActual === 'patr') cargarPatr();
  toast('Perfil de ' + quien);
}

async function sugerencias() {
  const cola = await DB.all().catch(() => []);
  const vistos = new Set();
  const opts = [];
  [...cola, ...recientes]
    .filter(m => m.tipo === f.tipo && (f.tipo !== 'Gasto' || m.categoria_app === f.categoria_app) && m.detalle)
    .sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)))
    .forEach(m => {
      const d = String(m.detalle).trim();
      if (d && !vistos.has(d.toLowerCase()) && opts.length < 8) { vistos.add(d.toLowerCase()); opts.push(d); }
    });
  $('#sugerencias').innerHTML = opts.map(d => `<option value="${esc(d)}"></option>`).join('');
}

function enlazarForm() {
  const seg = (sel, fn) => $(sel).addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    fn(b.dataset.v);
    pintarForm();
  });

  seg('#segTipo', v => {
    if (f.tipo === v) return;
    const importe = f.importe;
    const editId = f.id;
    if (editId) return; // no se cambia el tipo de un movimiento ya creado
    nuevoForm(v);
    f.importe = importe;
    if (v === 'Ingreso') f.pagado_por = quien || 'Fran';
  });
  seg('#formas', v => { f.forma_pago = v; });
  seg('#segPC', v => {
    f.personal_o_compartido = v;
    if (v === 'Personal' && !f.id) f.pagado_por = quien || 'Fran';
    recalcularReparto();
  });
  seg('#segFV', v => { f.fijo_o_variable = v; });
  seg('#segPagado', v => { f.pagado_por = v; });
  seg('#segRecibe', v => { f.pagado_por = v; });
  seg('#tiposIngreso', v => { f.tipo_ingreso = v; });
  seg('#movDesde', v => { f.desde = v; });
  seg('#movHacia', v => { f.hacia = v; });
  const elegirCat = v => {
    f.categoria_app = v;
    const c = catPorNombre(v);
    if (c && f.fijo_o_variable !== 'Cuotas') f.fijo_o_variable = c.fijo_o_variable || 'Variable';
    recalcularReparto();
  };
  seg('#cats', v => {
    if (f.grupo === v) return;
    f.grupo = v;
    const subs = subsDe(v);
    if (subs.length === 1) elegirCat(subs[0].categoria_app);   // ej. Educación
    else { f.categoria_app = ''; recalcularReparto(); }
  });
  seg('#subcats', v => elegirCat(v));
  $('#subcats').addEventListener('click', e => { if (e.target.closest('[data-nuevo="viaje"]')) nuevoViaje(elegirCat); });

  const moverCuotas = d => {
    f.cuotas = Math.min(CUOTAS_MAX, Math.max(CUOTAS_MIN, (f.cuotas || 3) + d));
    pintarCuotas();
  };
  $('#cuotasMenos').addEventListener('click', () => moverCuotas(-1));
  $('#cuotasMas').addEventListener('click', () => moverCuotas(1));

  $('#repartoBtn').addEventListener('click', () => { $('#repartoEdit').hidden = !$('#repartoEdit').hidden; });
  $('#rango').addEventListener('input', e => {
    f.pct_fran = Number(e.target.value);
    f.repartoManual = true;
    $('#rFran').textContent = f.pct_fran;
    $('#rCami').textContent = 100 - f.pct_fran;
    $('#repartoBtn').textContent = `F ${f.pct_fran}% · C ${100 - f.pct_fran}%`;
  });

  $('#importe').addEventListener('input', e => {
    // solo dígitos y un separador decimal
    let v = e.target.value.replace(/[^\d.,]/g, '');
    const i = v.search(/[.,]/);
    if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/[.,]/g, '').slice(0, 2);
    e.target.value = v;
    f.importe = v;
    pintarCuotas();
  });
  $('#importe').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#detalle').addEventListener('input', e => { f.detalle = e.target.value; });
  $('#detalle').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#fecha').addEventListener('change', e => {
    f.fecha = e.target.value || hoyStr();
    recalcularReparto();
    pintarForm();
  });
  $('#cancelarEdicion').addEventListener('click', () => { nuevoForm(); pintarForm(); });
  $('#form').addEventListener('submit', e => { e.preventDefault(); guardar(); });
}

// Evita guardar dos veces lo mismo: mientras se guarda se ignoran los toques extra (el 26-12 un
// Mercadona quedó 9 veces por tocar Guardar seguido) y si se repite el mismo gasto en 2 minutos, pregunta.
let guardando = false;
let ultimoGuardado = null; // { firma, t }
const REPETIDO_MS = 2 * 60 * 1000;

async function guardar() {
  if (guardando) return;
  guardando = true;
  try { await guardarAhora(); }
  finally { setTimeout(() => { guardando = false; }, 800); }
}

function firmaForm(importe) {
  return JSON.stringify([f.tipo, importe, f.tipo === 'Gasto' ? f.categoria_app : '', f.tipo === 'Movimiento' ? f.desde + '>' + f.hacia : '',
    f.tipo === 'Ingreso' ? f.tipo_ingreso : '', (f.detalle || '').trim().toLowerCase(), f.fecha, f.pagado_por, f.personal_o_compartido]);
}

async function guardarAhora() {
  const importe = parseImporte($('#importe').value);
  if (!(importe > 0)) { toast('Pon un importe'); $('#importe').focus(); return; }
  if (f.tipo === 'Gasto' && !f.categoria_app) { toast(f.grupo ? 'Elige una subcategoría' : 'Elige una categoría'); return; }
  if (f.tipo === 'Movimiento' && (!f.desde || !f.hacia)) { toast('Elegí desde qué cuenta y hacia cuál'); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) { toast('Fecha inválida'); return; }
  const firma = firmaForm(importe);
  if (!f.id && ultimoGuardado && ultimoGuardado.firma === firma && Date.now() - ultimoGuardado.t < REPETIDO_MS) {
    const seg = Math.max(1, Math.round((Date.now() - ultimoGuardado.t) / 1000));
    if (!confirm(`Ya guardaste este ${f.tipo.toLowerCase()} de ${fmtEUR(importe)} hace ${seg} s.\n¿Guardarlo otra vez?`)) return;
  }
  haptic();

  const ahora = new Date().toISOString();
  const gasto = f.tipo === 'Gasto';
  const esMov = f.tipo === 'Movimiento';
  const comp = gasto && f.personal_o_compartido === 'Compartido';
  const mov = {
    id: f.id || uuid(),
    creado_en: f.creado_en || ahora,
    cargado_por: f.cargado_por || quien,
    tipo: f.tipo,
    fecha: f.fecha,
    importe_eur: importe,
    categoria_app: gasto ? f.categoria_app : '',
    detalle: (f.detalle || '').trim(),
    forma_pago: esMov ? f.desde : (!gasto && CUENTA_INGRESO[f.tipo_ingreso]) || f.forma_pago || '',
    hacia: esMov ? f.hacia : '',
    personal_o_compartido: gasto ? f.personal_o_compartido : esMov ? '' : 'Personal',
    pagado_por: f.pagado_por || quien,
    pct_fran: comp ? f.pct_fran / 100 : '',
    pct_cami: comp ? (100 - f.pct_fran) / 100 : '',
    fijo_o_variable: gasto ? f.fijo_o_variable : '',
    tipo_ingreso: gasto || esMov ? '' : f.tipo_ingreso,
    estado: 'activo',
    editado_en: ahora,
    _sync: 'pendiente',
  };
  const eraEdicion = !!f.id;

  // Cuotas: una línea por cuota, la 1ª en la fecha elegida y cada una el mismo día del mes siguiente, ids <grupo>-c1..cN
  let movs = [mov];
  if (gasto && f.fijo_o_variable === 'Cuotas' && !eraEdicion) {
    const n = f.cuotas;
    const partes = dividirCuotas(importe, n);
    const base = mov.detalle || mov.categoria_app;
    movs = partes.map((imp, i) => Object.assign({}, mov, {
      id: mov.id + '-c' + (i + 1),
      fecha: sumarMeses(f.fecha, i),
      importe_eur: imp,
      detalle: `${base} (cuota ${i + 1}/${n})`,
    }));
  }

  try {
    for (const m of movs) await DB.put(m);
    if (!eraEdicion) ultimoGuardado = { firma, t: Date.now() };
  } catch (err) {
    toast('No se pudo guardar en el móvil: ' + err.message, 4000);
    return;
  }
  if (esMov) LS.set('desde.' + quien, mov.forma_pago);
  if (gasto) {
    LS.set('forma.' + quien, mov.forma_pago);
    LS.set('pc.' + quien, mov.personal_o_compartido);
  }

  const btn = $('#guardar');
  btn.classList.add('hecho');
  btn.textContent = '✓ Guardado';
  setTimeout(() => { btn.classList.remove('hecho'); pintarForm(); }, 700);
  toast(movs.length > 1
    ? `${movs.length} cuotas de ${fmtEUR(movs[movs.length - 1].importe_eur)} guardadas`
    : `${f.tipo} de ${fmtEUR(importe)} guardado`);

  nuevoForm(eraEdicion ? 'Gasto' : f.tipo);
  pintarForm();
  if (eraEdicion) irA('movs');
  else $('#importe').focus();
  actualizarBadge();
  sincronizar();
}

function editar(mov) {
  f = {
    id: mov.id, creado_en: mov.creado_en, cargado_por: mov.cargado_por,
    tipo: mov.tipo,
    importe: String(mov.importe_eur).replace('.', ','),
    forma_pago: mov.forma_pago || '',
    personal_o_compartido: mov.personal_o_compartido || 'Personal',
    pagado_por: mov.pagado_por || quien,
    pct_fran: mov.pct_fran === '' || mov.pct_fran == null ? 60 : Math.round(Number(mov.pct_fran) * 100),
    repartoManual: true,
    grupo: grupoDe(mov.categoria_app),
    categoria_app: (catPorNombre(mov.categoria_app) || {}).categoria_app || mov.categoria_app || '',
    fijo_o_variable: mov.fijo_o_variable || 'Variable',
    cuotas: 3,
    detalle: mov.detalle || '',
    fecha: String(mov.fecha).slice(0, 10),
    tipo_ingreso: mov.tipo_ingreso || 'Sueldo',
    desde: mov.tipo === 'Movimiento' ? mov.forma_pago : '',
    hacia: mov.hacia || '',
  };
  irA('cargar');
  pintarForm();
}

async function borrar(movOLista) {
  const lista = Array.isArray(movOLista) ? movOLista : [movOLista];
  const ahora = new Date().toISOString();
  for (const mov of lista) {
    const borrado = Object.assign({}, mov, { estado: 'borrado', editado_en: ahora, _sync: 'pendiente' });
    delete borrado._error;
    // Siempre se manda al servidor (si nunca llegó, el servidor responde "no existía").
    await DB.put(borrado);
  }
  const ids = new Set(lista.map(m => m.id));
  recientes = recientes.filter(r => !ids.has(r.id));
  LS.set('recientes', recientes);
  toast(lista.length > 1 ? `${lista.length} cuotas borradas` : 'Borrado');
  renderMovs();
  actualizarBadge();
  await sincronizar();
  if (vistaActual === 'resumen') recargarResumen();
  if (vistaActual === 'patr') cargarPatr();
}

/* ============================ Sincronización ============================ */

let sincronizando = false;
let repetirSync = false; // se guardó algo mientras sincronizábamos → otra vuelta al terminar

async function sincronizar({ avisar = false } = {}) {
  if (sincronizando) { repetirSync = true; return; }
  if (!configurado()) { actualizarBadge(); if (avisar) toast('Configura URL y token en Ajustes'); return; }
  const cola = await DB.all().catch(() => []);
  if (!cola.length) { actualizarBadge(); if (avisar) toast('Todo sincronizado ✓'); return; }
  sincronizando = true;
  actualizarBadge();
  try {
    const items = cola.map(({ _sync, _error, ...m }) => m);
    const res = await api('sync', { items });
    let errores = 0;
    for (const r of res) {
      const enviado = items.find(m => m.id === r.id);
      const actual = await DB.get(r.id);
      if (!actual || !enviado) continue;
      if (r.ok) {
        // Si se editó mientras sincronizábamos, se queda en cola para el próximo envío
        if (actual.editado_en === enviado.editado_en) await DB.del(r.id);
        recientes = recientes.filter(x => x.id !== r.id);
        if (r.estado !== 'borrado') recientes.unshift(Object.assign({}, enviado, { destino: r.destino, estado: r.estado }));
      } else {
        errores++;
        await DB.put(Object.assign(actual, { _sync: 'error', _error: r.error }));
      }
    }
    recientes = recientes.slice(0, 200);
    LS.set('recientes', recientes);
    if (avisar) toast(errores ? `${errores} con error (ver Movimientos)` : 'Sincronizado ✓');
  } catch (err) {
    if (avisar) toast('Sin conexión con el sheet: ' + err.message, 3500);
  } finally {
    sincronizando = false;
    actualizarBadge();
    if (vistaActual === 'movs') renderMovs();
    if (repetirSync) { repetirSync = false; setTimeout(() => sincronizar(), 50); }
  }
}

async function actualizarBadge() {
  const cola = await DB.all().catch(() => []);
  const b = $('#syncBadge');
  const errores = cola.filter(m => m._sync === 'error').length;
  if (!cola.length) {
    b.hidden = !!configurado();
    b.textContent = 'Sin configurar';
    b.classList.toggle('error', !configurado());
  } else {
    b.hidden = false;
    b.classList.toggle('error', errores > 0);
    b.textContent = sincronizando ? `Sincronizando ${cola.length}…`
      : errores ? `⚠️ ${errores} con error` : `⏳ ${cola.length} pendiente${cola.length > 1 ? 's' : ''}`;
  }
  const e = $('#estadoCola');
  if (e) e.textContent = cola.length ? `${cola.length} movimiento(s) pendiente(s) de sincronizar.` : 'No hay nada pendiente. ✓';
}

/* ============================ Vistas ============================ */

let vistaActual = 'cargar';
const TITULOS = { cargar: 'Cargar', movs: 'Movimientos', resumen: 'Resumen', ppto: 'Presupuesto', patr: 'Patrimonio', ajustes: 'Ajustes' };

function irA(v) {
  vistaActual = v;
  $$('.vista').forEach(s => s.classList.toggle('activa', s.id === 'v-' + v));
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.vista === v));
  $('#titulo').textContent = TITULOS[v];
  window.scrollTo(0, 0);
  if (v === 'movs') { renderMovs(); refrescarMovs(); }
  if (v === 'resumen') recargarResumen();
  if (v === 'ppto') cargarPpto();
  if (v === 'patr') cargarPatr();
  if (v === 'ajustes') { pintarAjustes(); cargarFijos(); }
}

/* ---------- Movimientos ---------- */

let movsMostrados = [];

async function renderMovs() {
  const cola = await DB.all().catch(() => []);
  const ids = new Set(cola.map(m => m.id));
  let lista = [...cola, ...recientes.filter(r => !ids.has(r.id))]
    .filter(m => m.estado !== 'borrado');
  if ($('#soloMios').checked) lista = lista.filter(m => m.cargado_por === quien || (m.cargado_por === 'Auto' && m.pagado_por === quien));
  lista.sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
  lista = lista.slice(0, 60);
  movsMostrados = lista;
  $('#movsVacio').hidden = lista.length > 0;
  $('#listaMovs').innerHTML = lista.map((m, i) => {
    const ing = m.tipo === 'Ingreso';
    const esMov = m.tipo === 'Movimiento';
    const ruta = esMov ? `${m.forma_pago} → ${m.hacia}` : '';
    const titulo = m.detalle || (esMov ? ruta : ing ? txtIngreso(m.tipo_ingreso) : m.categoria_app);
    const partes = [fmtCorta(m.fecha)];
    if (esMov) partes.push(m.detalle ? 'Movimiento · ' + ruta : 'Movimiento');
    else if (ing) partes.push('Ingreso · ' + txtIngreso(m.tipo_ingreso || ''), 'para ' + m.pagado_por);
    else partes.push(m.categoria_app, m.personal_o_compartido === 'Compartido' ? 'Compartido · pagó ' + m.pagado_por : 'Personal ' + m.pagado_por);
    partes.push('por ' + m.cargado_por);
    const st = m._sync === 'error' ? `<span class="st err">⚠️ ${esc(m._error || 'error')}</span>`
      : m._sync ? '<span class="st pend">⏳ pendiente</span>' : '<span class="st">✓</span>';
    const dueno = esMov ? 'mov' : !ing && m.personal_o_compartido === 'Compartido' ? 'comp' : m.pagado_por === 'Cami' ? 'cami' : 'fran';
    return `<li data-i="${i}" class="de-${dueno}">
      <span class="ico">${esc(iconoDe(m))}</span>
      <div class="main"><div class="l1">${esc(titulo)}</div><div class="l2">${esc(partes.filter(Boolean).join(' · '))}</div></div>
      <div><div class="monto${ing ? ' ing' : esMov ? ' mov' : ''}">${ing ? '+' : ''}${fmtEUR(m.importe_eur)}</div>${st}</div>
    </li>`;
  }).join('');
}

async function refrescarMovs(avisar) {
  if (!configurado() || !navigator.onLine) return;
  try {
    recientes = await api('list', { limite: 100 });
    LS.set('recientes', recientes);
    renderMovs();
    if (avisar) toast('Actualizado');
  } catch (err) {
    if (avisar) toast('No se pudo actualizar: ' + err.message, 3000);
  }
}

let movSeleccionado = null;

/** Las demás cuotas activas de la misma compra (cola local + lista del servidor). */
async function otrasCuotas(m) {
  const cola = await DB.all().catch(() => []);
  const g = grupoCuota(m);
  const vistos = new Set([m.id]);
  return [...cola, ...recientes].filter(x => {
    if (vistos.has(x.id) || x.estado === 'borrado' || !esCuota(x) || grupoCuota(x) !== g) return false;
    vistos.add(x.id);
    return true;
  });
}
function abrirMov(m) {
  movSeleccionado = m;
  const nombre = m.detalle || (m.tipo === 'Movimiento' ? m.forma_pago + ' → ' + m.hacia : m.categoria_app || m.tipo_ingreso);
  $('#dlgMovTexto').textContent = `${nombre} · ${fmtEUR(m.importe_eur)} · ${fmtCorta(m.fecha)}`;
  $('#dlgMov').showModal();
}

/* ---------- Mes y Año (comparten piezas) ---------- */

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nombreMes = ym => {
  const [y, m] = ym.split('-').map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** "+12,30 € (+15%)" con clase: más gasto = sube (rojo), menos = baja (verde). */
function difHTML(act, ant) {
  const d = Math.round(act) - Math.round(ant);
  if (!d) return '<span class="dif">igual</span>';
  const pct = ant > 0 ? ` (${d > 0 ? '+' : ''}${Math.round(d / ant * 100)}%)` : '';
  return `<span class="dif ${d > 0 ? 'sube' : 'baja'}">${d > 0 ? '+' : '−'}${fmtEUR(Math.abs(d))}${pct}</span>`;
}

function barraPct(gastado, ppto) {
  const pct = ppto > 0 ? gastado / ppto : (gastado > 0 ? 1.01 : 0);
  return { cls: pct > 1 ? 'over' : pct > 0.85 ? 'warn' : '', ancho: Math.min(100, Math.round(pct * 100)) };
}

function viajesHTML(viajes) {
  if (!viajes || !viajes.length) return '';
  return '<div class="viajes">' + viajes.map(v =>
    `<span class="vj${v.nombre === 'Sin viaje' ? ' sin' : ''}">✈️ ${esc(v.nombre)} <b>${fmtEUR(v.gastado)}</b></span>`).join('') + '</div>';
}

// Filas desplegadas (se mantienen al refrescar o volver a pintar)
const resumenAbiertas = new Set();
let resumenMovs = {}; // id de fila del detalle → movimiento

function enlazarDesplegables(sel) {
  $(sel).addEventListener('click', async e => {
    const li = e.target.closest('li[data-ref]');
    if (li) {
      const m = resumenMovs[li.dataset.ref];
      if (!m || !m.id) { toast('Cargado a mano en el sheet: edítalo allí'); return; }
      const cola = await DB.all().catch(() => []);
      const mov = cola.find(x => x.id === m.id) || recientes.find(x => x.id === m.id);
      if (mov) abrirMov(mov);
      else toast('Actualiza la lista en Movimientos para editarlo');
      return;
    }
    const row = e.target.closest('.row.tap');
    if (!row) return;
    const det = row.querySelector('.desp');
    const abrir = det.hidden;
    det.hidden = !abrir;
    row.classList.toggle('abierta', abrir);
    if (abrir) resumenAbiertas.add(row.dataset.clave); else resumenAbiertas.delete(row.dataset.clave);
  });
}

/* ---------- Resumen: Mes | Año ---------- */

let subResumen = LS.get('subResumen', 'mes') === 'anio' ? 'anio' : 'mes';

function mostrarSubResumen() {
  marcar($('#segResumen'), subResumen);
  $('#subMes').hidden = subResumen !== 'mes';
  $('#subAnio').hidden = subResumen !== 'anio';
}

function recargarResumen() {
  mostrarSubResumen();
  if (subResumen === 'anio') cargarAnio(); else cargarResumen();
}

/* ---------- Mes ---------- */

let mesResumen = hoyStr().slice(0, 7);

function moverMes(delta) {
  const [y, m] = mesResumen.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  mesResumen = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  cargarResumen();
}

async function cargarResumen() {
  $('#mesLabel').textContent = nombreMes(mesResumen);
  const clave = 'resumen.' + mesResumen + '.' + quien;
  const cache = LS.get(clave, null);
  if (cache) pintarResumen(cache, true);
  else $('#resumen').innerHTML = '<p class="vacio">Cargando…</p>';
  try {
    const data = await api('resumen', { mes: mesResumen, usuario: quien });
    LS.set(clave, data);
    if (data.mes === mesResumen) pintarResumen(data, false);
  } catch (err) {
    if (!cache) $('#resumen').innerHTML = `<p class="vacio">No se pudo cargar el resumen.<br>${esc(err.message)}</p>`;
  }
}

function pintarResumen(d, desdeCache) {
  const t = d.totales;
  const mesAnt = d.mesAnterior || '';
  const antCorto = mesAnt ? MESES_CORTOS[Number(mesAnt.slice(5, 7)) - 1] : 'mes anterior';
  Object.keys(resumenMovs).forEach(k => { if (k.startsWith('m|')) delete resumenMovs[k]; });
  const barras = (filas, seccion) => {
    if (!filas.length) return '<p class="vacio">Sin gastos ni presupuesto este mes.</p>';
    return '<div class="barras">' + filas.map(r => {
      const { cls, ancho } = barraPct(r.gastado, r.ppto);
      const movs = r.movimientos || [];
      const ant = r.anterior || 0;
      const tap = movs.length || ant > 0;
      const clave = 'm|' + seccion + '|' + r.categoria_excel + '|' + r.subcategoria_excel;
      const abierta = tap && resumenAbiertas.has(clave);
      const lista = !movs.length ? '' : '<ul class="det">' + movs.map((m, i) => {
        const ref = clave + '#' + i;
        resumenMovs[ref] = m;
        const q = m.fecha ? `${fmtCorta(m.fecha)} · ${esc(m.cargado_por)}` : 'a mano';
        return `<li data-ref="${esc(ref)}" class="${m.id ? 'editable' : ''}">
          <span class="dd"><span class="dt">${esc(m.detalle || r.nombre)}</span><span class="dq">${q}</span></span>
          <span class="di">${fmtEUR(m.importe)}</span></li>`;
      }).join('') + '</ul>';
      const desp = !tap ? '' : `<div class="desp"${abierta ? '' : ' hidden'}>
          <div class="cmp"><span>Este mes <b>${fmtEUR(r.gastado)}</b></span><span>${esc(antCorto)} <b>${fmtEUR(ant)}</b></span><span>${difHTML(r.gastado, ant)}</span></div>
          ${viajesHTML(r.viajes)}${lista}</div>`;
      return `<div class="row${tap ? ' tap' : ''}${abierta ? ' abierta' : ''}" data-clave="${esc(clave)}">
        <div class="top2"><span class="n">${esc(r.icono || '')} ${esc(r.nombre)}${movs.length ? ` <span class="cnt">${movs.length}</span>` : ''}</span>
        <span class="m"><b>${fmtEUR(r.gastado)}</b>${r.ppto ? ' / ' + fmtEUR(r.ppto) : ''}${tap ? '<span class="chev">›</span>' : ''}</span></div>
        <div class="bar"><i class="${cls}" style="width:${ancho}%"></i></div>${desp}</div>`;
    }).join('') + '</div>';
  };
  const vsAnt = (act, ant) => t.compartidoAnterior !== undefined ? `<div class="p">vs ${esc(antCorto)} ${difHTML(act, ant)}</div>` : '';
  $('#resumen').innerHTML = `
    <div class="totales">
      <div class="tot"><div class="k">Compartidos</div><div class="v">${fmtEUR(t.compartido)}</div><div class="p">de ${fmtEUR(t.compartidoPpto)}</div>${vsAnt(t.compartido, t.compartidoAnterior)}</div>
      <div class="tot"><div class="k">Personales (${esc(d.usuario)})</div><div class="v">${fmtEUR(t.personal)}</div><div class="p">de ${fmtEUR(t.personalPpto)}</div>${vsAnt(t.personal, t.personalAnterior)}</div>
      <div class="tot"><div class="k">Ingresos</div><div class="v">${fmtEUR(t.ingresos)}</div><div class="p">tuyos ${fmtEUR(t.ingresosUsuario)}</div></div>
    </div>
    <div class="bloque"><h3>Compartido</h3>${barras(d.compartido, 'c')}</div>
    <div class="bloque"><h3>Personal de ${esc(d.usuario)}</h3>${barras(d.personal, 'p')}</div>
    ${viajesAnioHTML(d)}
    ${desdeCache ? '<p class="vacio">Mostrando la última versión guardada…</p>' : ''}`;
}

/* ---------- Presupuesto ---------- */

let mesPpto = hoyStr().slice(0, 7);
const PPTO_CORTO = { ingresos: 'Ingresos', fijos: 'Fijos', variables: 'Variables', gustosC: 'Gustos|comp.', gustosP: 'Gustos|pers.', ahorroC: 'Ahorro|comp.', ahorroP: 'Ahorro|pers.' };

function moverPpto(delta) {
  const [y, m] = mesPpto.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  mesPpto = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  cargarPpto();
}

// De quién es el presupuesto que se ve: arranca en el perfil propio, se puede ver el del otro.
let personaPpto = null;
async function cargarPpto() {
  const persona = personaPpto || quien;
  marcar($('#segPpto'), persona);
  $('#pptoLabel').textContent = nombreMes(mesPpto);
  const clave = 'ppto.' + mesPpto + '.' + persona;
  const cache = LS.get(clave, null);
  if (cache) pintarPpto(cache, true);
  else $('#ppto').innerHTML = '<p class="vacio">Cargando…</p>';
  try {
    const data = await api('presupuesto', { mes: mesPpto, usuario: persona });
    LS.set(clave, data);
    if (data.mes === mesPpto && data.usuario === (personaPpto || quien)) pintarPpto(data, false);
  } catch (err) {
    if (!cache) $('#ppto').innerHTML = `<p class="vacio">No se pudo cargar el presupuesto.<br>${esc(err.message)}</p>`;
  }
}

const eur0 = n => Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' });

/** Gráfico de cascada en SVG: ingresos, cada resta y lo disponible. */
function cascadaSVG(pasos, disponible) {
  const W = 340, H = 220, top = 18, bottom = 30, left = 4;
  const barras = [];
  let acc = 0;
  pasos.forEach((p, i) => {
    if (i === 0) { barras.push({ p, a: 0, b: p.importe }); acc = p.importe; return; }
    barras.push({ p, a: acc, b: acc - p.importe }); acc -= p.importe;
  });
  barras.push({ p: { clave: 'disp', tipo: disponible < 0 ? 'neg' : 'disp', importe: disponible }, a: 0, b: disponible });
  const vals = barras.flatMap(x => [x.a, x.b]);
  const max = Math.max(1, ...vals), min = Math.min(0, ...vals);
  const y = v => top + (max - v) / (max - min) * (H - top - bottom - 14); // 14: lugar para el valor bajo la barra
  const n = barras.length, paso = (W - left) / n, ancho = Math.min(30, paso * 0.66);
  let svg = `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="eje"/>`;
  barras.forEach((x, i) => {
    const cx = left + paso * i + paso / 2;
    const y1 = y(Math.max(x.a, x.b)), y2 = y(Math.min(x.a, x.b));
    svg += `<rect x="${cx - ancho / 2}" y="${y1}" width="${ancho}" height="${Math.max(1.5, y2 - y1)}" rx="3" class="b-${x.p.tipo}"/>`;
    if (i < n - 1) {
      const sig = left + paso * (i + 1) + paso / 2;
      svg += `<line x1="${cx + ancho / 2}" x2="${sig - ancho / 2}" y1="${y(x.b)}" y2="${y(x.b)}" class="con"/>`;
    }
    const valor = x.p.clave === 'disp' || i === 0 ? x.p.importe : -x.p.importe;
    const ty = x.b >= x.a || x.p.clave === 'disp' && x.b >= 0 ? y1 - 4 : y2 + 11;
    svg += `<text x="${cx}" y="${ty}" class="val">${valor < 0 ? '−' : ''}${eur0(Math.abs(valor))}</text>`;
    const et = (x.p.clave === 'disp' ? 'Te|queda' : PPTO_CORTO[x.p.clave] || x.p.nombre).split('|');
    et.forEach((t, j) => { svg += `<text x="${cx}" y="${H - bottom + 14 + j * 11}" class="lab">${esc(t)}</text>`; });
  });
  return `<svg class="cascada" viewBox="0 0 ${W} ${H}" role="img" aria-label="Cascada del mes: ingresos, gastos, ahorro y lo que queda">${svg}</svg>`;
}

function pintarPpto(d, desdeCache) {
  const ing = d.pasos[0].importe || 0;
  const pct = v => ing > 0 ? Math.round(v / ing * 100) + '%' : '';
  const disp = d.disponible;
  const ambos = d.usuario === 'Ambos';
  const notas = [];
  if (d.ingresos.aCobrar > 0) notas.push(`Incluye ${fmtEUR(d.ingresos.aCobrar)} a cobrar (estimado).`);
  if (!d.meta) notas.push('Sin meta de ahorro este mes: lo que te queda es tu ahorro.');
  const filas = d.pasos.map(p => {
    const clave = 'ppto|' + p.clave;
    const abierta = resumenAbiertas.has(clave);
    let det = '';
    if (p.clave === 'ingresos') {
      det = p.lineas.length ? '<table class="tmes">' + p.lineas.map(l =>
        `<tr><td>${esc(l.nombre)}</td><td>${fmtEUR(l.importe)}</td></tr>`).join('') + '</table>' : '<p class="mini">Sin ingresos cargados este mes.</p>';
    } else if (p.tipo === 'aho') {
      det = p.clave === 'ahorroC'
        ? (ambos ? `<p class="mini">${Math.round(d.meta * 100)}% del aporte de los dos a la cuenta común (${fmtEUR(d.aporte)}).</p>`
          : `<p class="mini">${Math.round(d.meta * 100)}% de tu aporte a lo compartido (${fmtEUR(d.aporte)}, tu ${Math.round(d.pct * 100)}%).</p>`)
        : `<p class="mini">El resto de la meta: ${Math.round(d.meta * 100)}% de ${ambos ? 'los ingresos de los dos' : 'tus ingresos'} = ${fmtEUR(d.meta * ing)}.</p>`;
    } else if (p.lineas.length) {
      const dos = p.clave === 'fijos' || p.clave === 'variables';
      const celda = v => v ? fmtEUR(v) : '–';
      // Cada gasto: su detalle, el total si es compartido y tu parte en la columna que corresponde
      const gasto = m => {
        const de = m.de === 'compartido' && m.total !== m.parte ? ` <i>de ${fmtEUR(m.total)}</i>` : '';
        const v = m.parte ? fmtEUR(m.parte) : '0 €';
        return `<tr class="mv"><td>${esc(m.detalle)}${de}</td>${dos
          ? (m.de === 'compartido' ? `<td>${v}</td><td></td>` : `<td></td><td>${v}</td>`)
          : `<td>${v}</td>`}</tr>`;
      };
      det = '<table class="tmes tppto">' + (dos ? `<tr><th></th><th>${ambos ? 'Compartido' : 'Tu parte comp.'}</th><th>Personal</th></tr>` : '') + p.lineas.map(l =>
        `<tr class="ln"><td>${esc(l.icono || '')} ${esc(l.nombre)}</td>${dos ? `<td>${celda(l.compartido)}</td><td>${celda(l.personal)}</td>` : `<td>${fmtEUR(l.importe)}</td>`}</tr>`
        + (l.movs || []).map(gasto).join('')).join('') + '</table>';
    } else det = '<p class="mini">Nada este mes.</p>';
    return `<div class="row tap${abierta ? ' abierta' : ''}" data-clave="${esc(clave)}">
      <div class="top2"><span class="n"><i class="pt b-${p.tipo}"></i>${esc(p.nombre)}</span>
      <span class="m"><b>${p.clave === 'ingresos' ? '' : '−'}${fmtEUR(p.importe)}</b> <small>${p.clave === 'ingresos' ? '' : pct(p.importe)}</small><span class="chev">›</span></span></div>
      <div class="desp"${abierta ? '' : ' hidden'}>${det}</div></div>`;
  }).join('');
  $('#ppto').innerHTML = `
    <div class="disp-card">
      <div class="k">${ambos ? 'Les queda' : d.usuario === quien ? 'Te queda' : 'A ' + esc(d.usuario) + ' le queda'} para seguir gastando</div>
      <div class="v${disp < 0 ? ' neg' : ''}">${fmtEUR(disp)}</div>
      ${disp < 0 ? '<div class="p neg">Te pasaste del plan este mes.</div>' : ''}
      ${notas.map(t => `<div class="p">${esc(t)}</div>`).join('')}
    </div>
    ${cascadaSVG(d.pasos, disp)}
    <div class="bloque"><div class="barras">${filas}
      <div class="row total"><div class="top2"><span class="n"><i class="pt b-${disp < 0 ? 'neg' : 'disp'}"></i>Te queda</span><span class="m"><b>${fmtEUR(disp)}</b> <small>${pct(disp)}</small></span></div></div>
    </div></div>
    <p class="vacio">${ambos ? 'Vista compartida: los ingresos de los dos, todo lo compartido y los gastos personales de los dos.' : d.usuario === quien ? 'Ves tus ingresos, tu parte de lo compartido y tus gastos personales.' : 'Estás viendo el presupuesto de ' + esc(d.usuario) + ': sus ingresos, su parte de lo compartido y sus gastos personales.'}</p>
    ${desdeCache ? '<p class="vacio">Mostrando la última versión guardada…</p>' : ''}`;
}

/* ---------- Patrimonio ---------- */

let mesPatr = hoyStr().slice(0, 7);
let patrDatos = null;

function moverPatr(delta) {
  const [y, m] = mesPatr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  mesPatr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  cargarPatr();
}

async function cargarPatr() {
  $('#patrLabel').textContent = nombreMes(mesPatr);
  $('#patrNext').disabled = mesPatr >= hoyStr().slice(0, 7);
  const clave = 'patr.' + mesPatr + '.' + quien;
  const cache = LS.get(clave, null);
  if (cache) pintarPatr(cache, true);
  else $('#patr').innerHTML = '<p class="vacio">Cargando…</p>';
  try {
    const data = await api('patrimonio', { mes: mesPatr, usuario: quien });
    LS.set(clave, data);
    if (data.mes === mesPatr) pintarPatr(data, false);
  } catch (err) {
    if (!cache) $('#patr').innerHTML = `<p class="vacio">No se pudo cargar el patrimonio.<br>${esc(err.message)}</p>`;
  }
}

function varPct(v, etiqueta) {
  if (v === null || v === undefined) return `<span class="var">${etiqueta} —</span>`;
  const r = Math.round(v * 100);
  const s = (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + '%';
  return `<span class="var ${r > 0 ? 'sube' : r < 0 ? 'baja' : ''}">${etiqueta} <b>${s}</b></span>`;
}

const numInput = v => v === null || v === undefined ? '' : String(v).replace('.', ',');

function pintarPatr(d, desdeCache) {
  patrDatos = d;
  const tarj = d.valores.map(v => `
    <div class="patr-card c-${v.clave}${v.clave === 'patrimonio' ? ' grande' : ''}">
      <span class="mini">${esc(v.nombre)}</span>
      <strong>${v.valor === null ? '—' : fmtEUR(v.valor)}</strong>
      <div class="vars">${varPct(v.mom, 'vs mes ant.')}${varPct(v.yoy, 'vs año ant.')}</div>
    </div>`).join('');
  const futuro = d.mes > hoyStr().slice(0, 7);
  const campos = d.campos.map(c => `
    <label class="patr-campo">
      <span>${esc(c.nombre)}${c.moneda === 'USD' ? ' <small>(USD)</small>' : ''}</span>
      <input data-col="${c.col}" inputmode="decimal" autocomplete="off" autocorrect="off" placeholder="0" value="${esc(numInput(c.valor))}">
    </label>`).join('');
  const otros = d.faltan.filter(x => x.duenio !== quien);
  const mios = d.faltan.filter(x => x.duenio === quien);
  $('#patr').innerHTML = `
    <div class="patr-grid">${tarj}</div>
    ${d.existe ? '' : '<p class="vacio">Este mes todavía no tiene fila en Ahorros ESP: se crea el día 2 o cuando guardes tus valores.</p>'}
    ${futuro ? '' : `<div class="card">
      <span class="mini">Tus valores de ${esc(nombreMes(d.mes))}</span>
      ${campos || '<p class="vacio">No tienes valores para cargar.</p>'}
      ${campos ? '<button id="patrGuardar" class="btn">Guardar</button>' : ''}
      ${mios.length ? `<p class="mini">Te falta cargar: ${mios.map(x => esc(x.nombre)).join(', ')}</p>` : ''}
      ${otros.length ? `<p class="mini">A ${otros[0].duenio} le falta: ${otros.map(x => esc(x.nombre)).join(', ')}</p>` : ''}
    </div>`}
    ${desdeCache ? '<p class="vacio">Mostrando la última versión guardada…</p>' : ''}`;
}

async function guardarPatr() {
  const d = patrDatos;
  if (!d) return;
  const valores = {};
  $$('#patr input[data-col]').forEach(inp => {
    const c = d.campos.find(x => String(x.col) === inp.dataset.col);
    const nuevo = inp.value.trim();
    if (nuevo !== numInput(c.valor)) valores[inp.dataset.col] = nuevo;
  });
  if (!Object.keys(valores).length) { toast('No hay cambios'); return; }
  const btn = $('#patrGuardar');
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    const data = await api('patrimonioGuardar', { mes: d.mes, usuario: quien, valores });
    LS.set('patr.' + d.mes + '.' + quien, data);
    if (data.mes === mesPatr) pintarPatr(data, false);
    toast('Guardado ✓');
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Guardar';
    toast('No se pudo guardar: ' + err.message, 3500);
  }
}

/* ---------- Año ---------- */

let anioResumen = new Date().getFullYear();

function moverAnio(delta) {
  anioResumen += delta;
  cargarAnio();
}

async function cargarAnio() {
  $('#anioLabel').textContent = String(anioResumen);
  $('#anioNext').disabled = anioResumen >= new Date().getFullYear();
  const clave = 'anio.' + anioResumen + '.' + quien;
  const cache = LS.get(clave, null);
  if (cache) pintarAnio(cache, true);
  else $('#anio').innerHTML = '<p class="vacio">Cargando…</p>';
  try {
    const data = await api('resumenAnio', { anio: anioResumen, usuario: quien });
    LS.set(clave, data);
    if (data.anio === anioResumen) pintarAnio(data, false);
  } catch (err) {
    if (!cache) $('#anio').innerHTML = `<p class="vacio">No se pudo cargar el año.<br>${esc(err.message)}</p>`;
  }
}

function pintarAnio(d, desdeCache) {
  const t = d.totales;
  const prev = d.anio - 1;
  const hasta = d.hasta || 12;
  const periodo = hasta === 12 ? 'año completo' : 'ene–' + MESES_CORTOS[hasta - 1];
  const barras = (filas, seccion) => {
    const visibles = filas.filter(r => r.gastado || r.ppto || r.anterior);
    if (!visibles.length) return '<p class="vacio">Sin gastos ni presupuesto este año.</p>';
    return '<div class="barras">' + visibles.map(r => {
      const { cls, ancho } = barraPct(r.gastado, r.ppto);
      const clave = 'a|' + seccion + '|' + r.categoria_excel + '|' + r.subcategoria_excel;
      const abierta = resumenAbiertas.has(clave);
      const filasMes = [];
      for (let i = 0; i < hasta; i++) {
        const a = r.meses[i] || 0, b = r.mesesAnterior[i] || 0;
        if (!a && !b) continue;
        filasMes.push(`<tr><td>${MESES_CORTOS[i]}</td><td>${a ? fmtEUR(a) : '—'}</td><td>${b ? fmtEUR(b) : '—'}</td></tr>`);
      }
      const tabla = filasMes.length ? `<table class="tmes"><thead><tr><th></th><th>${d.anio}</th><th>${prev}</th></tr></thead><tbody>${filasMes.join('')}</tbody></table>` : '';
      const desp = `<div class="desp"${abierta ? '' : ' hidden'}>
          <div class="cmp"><span>${d.anio} <b>${fmtEUR(r.gastado)}</b></span><span>${prev} <b>${fmtEUR(r.anterior)}</b></span><span>${difHTML(r.gastado, r.anterior)}</span></div>
          ${r.ppto ? `<p class="mini">Presupuesto: ${fmtEUR(r.pptoMensual)}/mes · ${fmtEUR(r.ppto)}/año · ${r.ppto >= r.gastado ? 'quedan ' + fmtEUR(r.ppto - r.gastado) : 'pasado por ' + fmtEUR(r.gastado - r.ppto)}</p>` : ''}
          ${viajesHTML(r.viajes)}${tabla}</div>`;
      return `<div class="row tap${abierta ? ' abierta' : ''}" data-clave="${esc(clave)}">
        <div class="top2"><span class="n">${esc(r.icono || '')} ${esc(r.nombre)}</span>
        <span class="m"><b>${fmtEUR(r.gastado)}</b>${r.ppto ? ' / ' + fmtEUR(r.ppto) : ''}<span class="chev">›</span></span></div>
        <div class="bar"><i class="${cls}" style="width:${ancho}%"></i></div>
        <div class="vsprev">${prev}: ${fmtEUR(r.anterior)} · ${difHTML(r.gastado, r.anterior)}</div>${desp}</div>`;
    }).join('') + '</div>';
  };
  $('#anio').innerHTML = `
    <p class="ayuda centro">${d.anio} vs ${prev}, mismos meses (${periodo}). Presupuesto anual = mensual × 12.</p>
    <div class="totales">
      <div class="tot"><div class="k">Compartidos</div><div class="v">${fmtEUR(t.compartido)}</div><div class="p">de ${fmtEUR(t.compartidoPpto)}</div><div class="p">vs ${prev} ${difHTML(t.compartido, t.compartidoAnterior)}</div></div>
      <div class="tot"><div class="k">Personales (${esc(d.usuario)})</div><div class="v">${fmtEUR(t.personal)}</div><div class="p">de ${fmtEUR(t.personalPpto)}</div><div class="p">vs ${prev} ${difHTML(t.personal, t.personalAnterior)}</div></div>
      <div class="tot"><div class="k">Total ${d.anio}</div><div class="v">${fmtEUR(t.compartido + t.personal)}</div><div class="p">${prev}: ${fmtEUR(t.compartidoAnterior + t.personalAnterior)}</div></div>
    </div>
    <div class="bloque"><h3>Compartido</h3>${barras(d.compartido, 'c')}</div>
    <div class="bloque"><h3>Personal de ${esc(d.usuario)}</h3>${barras(d.personal, 'p')}</div>
    ${viajesAnioHTML(d)}
    ${desdeCache ? '<p class="vacio">Mostrando la última versión guardada…</p>' : ''}`;
}

/** Viajes hechos en el año (por fecha del viaje): costo total con todas sus cuotas. */
function viajesAnioHTML(d) {
  const vs = d.viajes || [];
  if (!vs.length) return '';
  const mesTxt = (y, m) => MESES_CORTOS[m - 1] + '-' + String(y).slice(-2);
  const filas = vs.map(v => {
    const clave = 'v|' + d.anio + '|' + v.nombre;
    const abierta = resumenAbiertas.has(clave);
    const partes = [];
    if (v.compartido) partes.push('Compartido ' + fmtEUR(v.compartido));
    if (v.personal) partes.push('Tuyo ' + fmtEUR(v.personal));
    const lineas = v.lineas.map(l => `<tr><td>${esc(mesTxt(l.y, l.m))}</td><td>${esc(l.detalle)}${l.de === 'personal' ? ' <i>(tuyo)</i>' : ''}</td><td>${fmtEUR(l.importe)}</td></tr>`).join('');
    return `<div class="row tap${abierta ? ' abierta' : ''}" data-clave="${esc(clave)}">
      <div class="top2"><span class="n">✈️ ${esc(v.nombre)}${v.m ? ` <small>${MESES_CORTOS[v.m - 1]}</small>` : ''}</span>
      <span class="m"><b>${fmtEUR(v.total)}</b><span class="chev">›</span></span></div>
      <div class="vsprev">${partes.join(' · ')} · ${v.lineas.length} gasto${v.lineas.length === 1 ? '' : 's'}</div>
      <div class="desp"${abierta ? '' : ' hidden'}><table class="tmes tviaje"><tbody>${lineas}</tbody></table></div></div>`;
  }).join('');
  const total = vs.reduce((s, v) => s + v.total, 0);
  return `<div class="bloque"><h3>✈️ Viajes de ${d.anio} · ${fmtEUR(total)}</h3>
    <p class="mini">Costo de cada viaje con todas sus cuotas, aunque se hayan pagado en otro mes o año.</p>
    <div class="barras">${filas}</div></div>`;
}

/* ---------- Fijos ---------- */

async function cargarFijos() {
  const cache = LS.get('fijos', null);
  if (cache) pintarFijos(cache);
  try {
    const data = await api('fijos');
    LS.set('fijos', data);
    pintarFijos(data);
  } catch (err) {
    if (!cache) $('#listaFijos').innerHTML = `<li><span class="main l2">No se pudieron cargar: ${esc(err.message)}</span></li>`;
  }
}

function pintarFijos(lista) {
  $('#listaFijos').innerHTML = lista.map(x => {
    const c = catPorNombre(x.categoria_app);
    return `<li>
      <span class="ico">${esc(c ? c.icono : '🔁')}</span>
      <div class="main"><div class="l1">${esc(x.descripcion)} · ${fmtEUR(x.importe)}</div>
        <div class="l2">${esc(x.categoria_app)} · ${esc(x.personal_o_compartido)} · pagó ${esc(x.pagado_por)} · día ${esc(x.dia_del_mes)}</div></div>
      <label class="switch"><input type="checkbox" data-fila="${x.fila}" ${x.activo ? 'checked' : ''} aria-label="Activo"></label>
    </li>`;
  }).join('') || '<li><span class="main l2">No hay fijos en la tab Fijos.</span></li>';
}

/* ---------- Ajustes ---------- */

function pintarAjustes() {
  marcar($('#segQuien'), quien);
  $('#cfgUrl').value = LS.get('url', '');
  $('#cfgToken').value = LS.get('token', '');
  $('#version').textContent = 'Versión ' + VERSION;
  actualizarBadge();
}

async function probarConexion() {
  $('#cfgEstado').textContent = 'Probando conexión…';
  try {
    await cargarConfig();
    $('#cfgEstado').textContent = 'Conectado ✓ Configuración cargada.';
    sincronizar();
    refrescarMovs();
  } catch (err) {
    $('#cfgEstado').textContent = '❌ ' + err.message;
  }
}

function codigoConfig() {
  return 'GFC1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ u: LS.get('url', ''), t: LS.get('token', '') }))));
}
function leerCodigo(txt) {
  // Tolerante: el prefijo puede llegar en minúsculas (iOS/WhatsApp) y con espacios o saltos de línea
  const limpio = String(txt || '').replace(/[\s\u200B-\u200D\uFEFF]/g, '');
  const m = /GFC1:([A-Za-z0-9+/=_-]+)/i.exec(limpio);
  if (!m) return null;
  let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  try {
    const c = JSON.parse(decodeURIComponent(escape(atob(b64))));
    return c && c.u && c.t ? c : null;
  } catch (e) { return null; }
}

function enlazarAjustes() {
  $('#segQuien').addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    if (b.dataset.v !== quien) cambiarPerfil(b.dataset.v);
  });
  $('#guardarCfg').addEventListener('click', () => {
    LS.set('url', $('#cfgUrl').value.trim());
    LS.set('token', $('#cfgToken').value.trim());
    probarConexion();
  });
  $('#copiarCodigo').addEventListener('click', async () => {
    if (!configurado()) { toast('Primero configura URL y token'); return; }
    try { await navigator.clipboard.writeText(codigoConfig()); toast('Código copiado. Mándaselo por WhatsApp'); }
    catch (e) { $('#pegarCodigo').value = codigoConfig(); $('#pegarCodigo').select(); toast('Cópialo del recuadro'); }
  });
  const aplicarCodigo = e => {
    const c = leerCodigo(e.target.value);
    if (!c) {
      if (e.type === 'change' && e.target.value.trim()) toast('Ese código no es válido. Cópialo entero de nuevo.', 3500);
      return;
    }
    LS.set('url', c.u); LS.set('token', c.t);
    e.target.value = '';
    pintarAjustes();
    probarConexion();
  };
  $('#pegarCodigo').addEventListener('input', aplicarCodigo);
  $('#pegarCodigo').addEventListener('change', aplicarCodigo);
  $('#forzarSync').addEventListener('click', () => sincronizar({ avisar: true }));
  $('#recargarCfg').addEventListener('click', async () => {
    try { await cargarConfig(); toast('Configuración recargada ✓'); }
    catch (err) { toast('Error: ' + err.message, 3000); }
  });
}

/* ============================ Arranque ============================ */

function enlazarGeneral() {
  $$('.tabs button').forEach(b => b.addEventListener('click', () => irA(b.dataset.vista)));
  $('#syncBadge').addEventListener('click', () => configurado() ? sincronizar({ avisar: true }) : irA('ajustes'));
  $('#soloMios').checked = LS.get('soloMios', false);
  $('#soloMios').addEventListener('change', e => { LS.set('soloMios', e.target.checked); renderMovs(); });
  $('#refrescarMovs').addEventListener('click', () => refrescarMovs(true));
  $('#listaMovs').addEventListener('click', e => {
    const li = e.target.closest('li[data-i]');
    if (li) abrirMov(movsMostrados[Number(li.dataset.i)]);
  });
  $('#dlgCerrar').addEventListener('click', () => $('#dlgMov').close());
  $('#dlgEditar').addEventListener('click', () => { $('#dlgMov').close(); editar(movSeleccionado); });
  $('#dlgBorrar').addEventListener('click', async () => {
    const m = movSeleccionado;
    $('#dlgMov').close();
    if (!confirm(`¿Borrar "${m.detalle || m.categoria_app || m.tipo_ingreso}" de ${fmtEUR(m.importe_eur)}?\nSe elimina también del sheet.`)) return;
    if (esCuota(m)) {
      const otras = await otrasCuotas(m);
      if (otras.length && confirm(`Es parte de una compra en cuotas.\n¿Borrar también las otras ${otras.length} cuotas?`)) {
        borrar([m, ...otras]);
        return;
      }
    }
    borrar(m);
  });
  $('#perfil').addEventListener('click', () => {
    if (!quien) return;
    const otro = quien === 'Fran' ? 'Cami' : 'Fran';
    if (f.id) { toast('Termina o cancela la edición antes de cambiar de perfil'); return; }
    if (confirm(`¿Cambiar al perfil de ${otro}?`)) cambiarPerfil(otro);
  });
  $('#mesPrev').addEventListener('click', () => moverMes(-1));
  $('#mesNext').addEventListener('click', () => moverMes(1));
  $('#anioPrev').addEventListener('click', () => moverAnio(-1));
  $('#anioNext').addEventListener('click', () => moverAnio(1));
  $('#segResumen').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b || b.dataset.v === subResumen) return;
    subResumen = b.dataset.v;
    LS.set('subResumen', subResumen);
    recargarResumen();
  });
  $('#patrPrev').addEventListener('click', () => moverPatr(-1));
  $('#patrNext').addEventListener('click', () => moverPatr(1));
  $('#patr').addEventListener('click', e => { if (e.target.closest('#patrGuardar')) guardarPatr(); });
  enlazarDesplegables('#resumen');
  enlazarDesplegables('#anio');
  enlazarDesplegables('#ppto');
  $('#segPpto').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b || b.dataset.v === (personaPpto || quien)) return;
    personaPpto = b.dataset.v;
    cargarPpto();
  });
  $('#pptoPrev').addEventListener('click', () => moverPpto(-1));
  $('#pptoNext').addEventListener('click', () => moverPpto(1));
  $('#listaFijos').addEventListener('change', async e => {
    const inp = e.target.closest('input[data-fila]');
    if (!inp) return;
    inp.disabled = true;
    try {
      const data = await api('fijoToggle', { fila: Number(inp.dataset.fila), activo: inp.checked });
      LS.set('fijos', data);
      pintarFijos(data);
      toast(inp.checked ? 'Fijo activado' : 'Fijo desactivado');
    } catch (err) {
      inp.checked = !inp.checked;
      inp.disabled = false;
      toast('No se pudo cambiar (¿sin conexión?)', 3000);
    }
  });

  window.addEventListener('online', () => sincronizar());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { sincronizar(); if (!f.id && !f.importe) { f.fecha = hoyStr(); pintarForm(); } }
  });
  setInterval(() => { if (navigator.onLine) sincronizar(); }, 60000);
}

function pedirQuien() {
  const dlg = $('#dlgQuien');
  dlg.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    quien = b.dataset.v;
    LS.set('quien', quien);
    dlg.close();
    nuevoForm();
    pintarForm();
    irA(configurado() ? 'cargar' : 'ajustes');
    if (!configurado()) toast('Ahora pega la URL y el token (o el código de configuración)', 4000);
  });
  dlg.addEventListener('cancel', e => e.preventDefault());
  dlg.showModal();
}

function iniciar() {
  renderFormEstatico();
  nuevoForm();
  enlazarForm();
  enlazarAjustes();
  enlazarGeneral();
  pintarForm();
  actualizarBadge();
  $('#version').textContent = 'Versión ' + VERSION;

  if (!quien) pedirQuien();
  else $('#importe').focus();

  if (configurado() && navigator.onLine) {
    sincronizar();
    cargarConfig().catch(() => { /* seguimos con la config guardada */ });
    refrescarMovs();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin offline */ });
  }
}

iniciar();
