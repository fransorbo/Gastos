/**
 * API de la app. Todas las peticiones son POST con Content-Type text/plain y
 * un JSON en el body: { token, action, ...datos }.
 *
 * Acciones:
 *   bootstrap  → configuración (categorías, formas de pago, reparto, % ingresos)
 *   sync       → { items: [movimiento, ...] } crea/edita/borra (idempotente por id)
 *   list       → últimos movimientos
 *   resumen    → { mes: 'AAAA-MM', usuario: 'Fran'|'Cami' } (incluye el mes anterior para comparar)
 *   resumenAnio→ { anio: 2026, usuario } año vs mismos meses del año anterior y presupuesto anual
 *   presupuesto→ { mes: '2026-12', usuario } cascada del mes de esa persona (ingresos, fijos, variables, gustos, ahorro)
 *   patrimonio → { mes: '2026-12', usuario } valores de Ahorros ESP (Cuentas Esp) y los campos Manual de esa persona
 *   patrimonioGuardar → { mes, usuario, valores: { col: número } } guarda los Manual de esa persona
 *   nuevoViaje → { nombre: 'PAR 27' } agrega un viaje (subcategoría de Viajes) en Config
 *   fijos      → lista de la tab Fijos
 *   fijoToggle → { fila, activo }
 */

function doGet() {
  return json_({ ok: true, msg: 'Backend de gastos funcionando. Usa la app para cargar datos.' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'JSON inválido' });
  }
  if (!tokenValido_(req.token)) return json_({ ok: false, error: 'Token incorrecto' });

  try {
    switch (req.action) {
      case 'bootstrap': return json_({ ok: true, data: bootstrap_() });
      case 'sync': return json_({ ok: true, data: sincronizar(req.items || []) });
      case 'list': return json_({ ok: true, data: listarMovimientos_(req.limite || 50) });
      case 'resumen': return json_({ ok: true, data: resumenMes_(req.mes, req.usuario) });
      case 'resumenAnio': return json_({ ok: true, data: resumenAnio_(req.anio, req.usuario) });
      case 'presupuesto': return json_({ ok: true, data: presupuesto_(req.mes, req.usuario) });
      case 'patrimonio': return json_({ ok: true, data: patrimonio_(req.mes, usuarioValido_(req.usuario)) });
      case 'patrimonioGuardar': return json_({ ok: true, data: patrimonioGuardar_(req.mes, usuarioValido_(req.usuario), req.valores) });
      case 'nuevoViaje': return json_({ ok: true, data: nuevoViaje_(req.nombre) });
      case 'fijos': return json_({ ok: true, data: listarFijos_() });
      case 'fijoToggle': return json_({ ok: true, data: toggleFijo_(req.fila, req.activo) });
      default: return json_({ ok: false, error: 'Acción desconocida: ' + req.action });
    }
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function tokenValido_(token) {
  const real = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
  return !!real && typeof token === 'string' && token === real;
}

function usuarioValido_(u) {
  if (u !== 'Fran' && u !== 'Cami') throw new Error('Usuario inválido');
  return u;
}

/* ================================ Acceso a sheets ================================ */

const _cache = {};

function ssCompartido_() {
  return _cache.ssC || (_cache.ssC = SpreadsheetApp.openById(SHEET_COMPARTIDO_ID));
}
function ssFran_() {
  return _cache.ssF || (_cache.ssF = SpreadsheetApp.openById(SHEET_FRAN_ID));
}
function hoja_(nombre) {
  const ss = (nombre === TAB.FRAN || nombre === TAB.AHORROS) ? ssFran_() : ssCompartido_();
  const sh = ss.getSheetByName(nombre);
  if (!sh) throw new Error('No existe la tab "' + nombre + '". ¿Ejecutaste setup()?');
  return sh;
}

function fmtFecha_(d) {
  if (!d) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}
function fmtFechaHora_(d) {
  if (!d) return '';
  if (typeof d === 'string') return d;
  return Utilities.formatDate(d, TZ, "yyyy-MM-dd'T'HH:mm:ss");
}
function parseFecha_(s) {
  // 'AAAA-MM-DD' → Date a mediodía (evita saltos por zona horaria)
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  if (!m) throw new Error('Fecha inválida: ' + s);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}
function num_(v) {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined || v === '') return 0;
  let s = String(v).replace(/[€$\s]/g, '');
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+%?$/.test(s)) s = s.replace(/\./g, ''); // 1.055 → 1055
  else s = s.replace(',', '.');
  const pct = s.endsWith('%');
  const n = parseFloat(s.replace('%', ''));
  if (isNaN(n)) return 0;
  return pct ? n / 100 : n;
}

/* ================================ Config ================================ */

function leerConfig_() {
  if (_cache.config) return _cache.config;
  const values = hoja_(TAB.CONFIG).getDataRange().getValues();
  const head = values[0].map(h => String(h).trim());
  const col = name => head.indexOf(name);
  const bloque = (start, n) => {
    const out = [];
    if (start < 0) return out;
    for (let r = 1; r < values.length; r++) {
      const fila = values[r].slice(start, start + n);
      if (String(fila[0]).trim() === '') continue;
      out.push(fila);
    }
    return out;
  };

  const categorias = bloque(col('categoria_app'), 8).map(f => ({
    categoria_app: String(f[0]).trim(),
    categoria_excel: String(f[1]).trim(),
    subcategoria_excel: String(f[2]).trim(),
    fijo_o_variable: String(f[3]).trim() || 'Variable',
    orden: num_(f[4]),
    icono: String(f[5]).trim(),
    mostrar: String(f[6]).trim() || 'chip',
    padre: String(f[7]).trim(),
  })).sort((a, b) => a.orden - b.orden);

  // Formas de pago: un orden por persona (orden_fran / orden_cami). Vacío = esa persona no la ve.
  // Compatible con el formato viejo (una sola columna "orden" para los dos).
  const filasFp = bloque(col('forma_pago'), 3);
  const porPersona = cIdx => filasFp
    .map(f => ({ nombre: String(f[0]).trim(), orden: f[cIdx] }))
    .filter(x => String(x.orden).trim() !== '')
    .sort((a, b) => num_(a.orden) - num_(b.orden)).map(x => x.nombre);
  const formasPagoPorPersona = col('orden_fran') >= 0
    ? { Fran: porPersona(1), Cami: col('orden_cami') >= 0 ? porPersona(2) : porPersona(1) }
    : { Fran: porPersona(1), Cami: porPersona(1) };
  const formasPago = formasPagoPorPersona.Fran;

  const reparto = {};
  bloque(col('reparto_categoria'), 3).forEach(f => {
    reparto[String(f[0]).trim()] = { fran: num_(f[1]), cami: num_(f[2]) };
  });

  const parametros = {};
  bloque(col('clave'), 2).forEach(f => { parametros[String(f[0]).trim()] = f[1]; });

  _cache.config = { categorias, formasPago, formasPagoPorPersona, reparto, parametros };
  return _cache.config;
}

/** Subcategoría elegible por su nombre (los grupos no se pueden guardar). Acepta nombres de la versión anterior. */
function categoriaPorNombre_(nombre) {
  const elegibles = leerConfig_().categorias.filter(c => c.mostrar !== 'grupo' && c.subcategoria_excel);
  const n = String(nombre || '').trim();
  return elegibles.find(c => c.categoria_app === n)
    || (ALIAS_CATEGORIAS[n] ? elegibles.find(c => c.categoria_app === ALIAS_CATEGORIAS[n]) : null)
    || null;
}

/** Viajes cargados en Config (subcategorías de Viajes), del más largo al más corto para buscar prefijos. */
function viajes_() {
  return leerConfig_().categorias.filter(c => c.mostrar === 'viaje').map(c => c.categoria_app)
    .sort((a, b) => b.length - a.length);
}

/** Agrega un viaje nuevo al final de las categorías de Config (columnas A–H). Devuelve la config nueva. */
function nuevoViaje_(nombre) {
  nombre = String(nombre || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 20);
  if (!nombre) throw new Error('Pon un nombre para el viaje');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Ocupado, prueba de nuevo');
  try {
    delete _cache.config;
    const cats = leerConfig_().categorias;
    if (cats.some(c => c.mostrar !== 'grupo' && norm_(c.categoria_app) === norm_(nombre))) {
      throw new Error('Ya existe "' + nombre + '"');
    }
    const sh = hoja_(TAB.CONFIG);
    const colA = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getValues();
    let fila = colA.length + 1;
    for (let r = 1; r < colA.length; r++) if (String(colA[r][0]).trim() === '') { fila = r + 1; break; }
    const orden = cats.reduce((m, c) => Math.max(m, c.orden), 0) + 1;
    sh.getRange(fila, 1, 1, 8).setValues([[nombre, 'Viajes_Eventos_Otros', 'Viajes', 'Variable', orden, '✈️', 'viaje', 'Viajes']]);
    SpreadsheetApp.flush();
    delete _cache.config;
  } finally {
    lock.releaseLock();
  }
  return bootstrap_();
}

/* ============================ % de ingresos por mes ============================ */

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * Lee la tab Ingresos y devuelve { 'AAAA-MM': { fran: 0.6, cami: 0.4 } } solo para
 * meses completos (los dos con % > 0).
 */
function leerPctIngresos_() {
  if (_cache.pct) return _cache.pct;
  const v = hoja_(TAB.INGRESOS).getDataRange().getValues();
  const out = {};

  // Fila del título "PORCENTAJE..."
  let rTitulo = -1;
  for (let r = 0; r < v.length && rTitulo < 0; r++) {
    if (v[r].some(c => /PORCENTAJE/i.test(String(c)))) rTitulo = r;
  }
  if (rTitulo < 0) { _cache.pct = out; return out; }
  const rMeses = rTitulo + 1;
  let rCami = -1, rFran = -1;
  for (let r = rMeses + 1; r < Math.min(v.length, rMeses + 6); r++) {
    const a = String(v[r][0]).trim().toUpperCase();
    if (a === 'CAMI' && rCami < 0) rCami = r;
    if (a === 'FRAN' && rFran < 0) rFran = r;
  }
  if (rCami < 0 || rFran < 0) { _cache.pct = out; return out; }

  // Años: primera fila, rellenando hacia la derecha
  let anio = null;
  for (let c = 1; c < v[0].length; c++) {
    const y = parseInt(String(v[0][c]).trim(), 10);
    if (y > 2000 && y < 2100) anio = y;
    const nombreMes = String(v[rMeses][c]).trim().toLowerCase().replace(/\s*\d+$/, '');
    const m = MESES.indexOf(nombreMes);
    if (!anio || m < 0) continue;
    const fran = num_(v[rFran][c]);
    const cami = num_(v[rCami][c]);
    // Un mes solo cuenta si los DOS tienen ingresos: desde nov-26 la matriz se rellena sola
    // desde Movimientos, y a principio de mes puede estar cargado solo un sueldo (daría 100/0).
    if (!(fran > 0 && cami > 0)) continue;
    const key = anio + '-' + String(m + 1).padStart(2, '0');
    out[key] = { fran: Math.round(fran * 1000) / 1000, cami: Math.round(cami * 1000) / 1000 };
  }
  _cache.pct = out;
  return out;
}

/** Reparto para un gasto compartido: excepción por categoría o % de ingresos del mes. */
function repartoPara_(categoriaApp, fechaStr) {
  const cfg = leerConfig_();
  if (cfg.reparto[categoriaApp]) return cfg.reparto[categoriaApp];
  if (ALIAS_CATEGORIAS[categoriaApp] && cfg.reparto[ALIAS_CATEGORIAS[categoriaApp]]) return cfg.reparto[ALIAS_CATEGORIAS[categoriaApp]];
  const pct = leerPctIngresos_();
  const key = String(fechaStr).slice(0, 7);
  if (pct[key]) return pct[key];
  const keys = Object.keys(pct).sort();
  const previas = keys.filter(k => k <= key);
  const usar = previas.length ? previas[previas.length - 1] : keys[keys.length - 1];
  if (usar) return pct[usar];
  const f = num_(cfg.parametros.reparto_defecto_fran) || 0.6;
  return { fran: f, cami: Math.round((1 - f) * 1000) / 1000 };
}

/* ================================ Bootstrap ================================ */

function bootstrap_() {
  const cfg = leerConfig_();
  const tipos = String(cfg.parametros.tipos_ingreso || 'Sueldo,Paro,Extra-freelance,Reembolso-devolución,Intereses,Bizum')
    .split(',').map(s => s.trim()).filter(Boolean);
  return {
    categorias: cfg.categorias,
    formasPago: cfg.formasPago,
    formasPagoPorPersona: cfg.formasPagoPorPersona,
    reparto: cfg.reparto,
    pctIngresos: leerPctIngresos_(),
    tiposIngreso: tipos,
    transferencias: { cuentas: CUENTAS_TRANSF, pares: PARES_TRANSF },
    servidor: fmtFechaHora_(new Date()),
  };
}
