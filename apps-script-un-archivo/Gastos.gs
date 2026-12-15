// ============================================================================
// Gastos Fran & Cami — backend completo en UN archivo (generado por tests/combinar.sh).
// Pega TODO esto en el editor de Apps Script. El código fuente está en /apps-script.
// ============================================================================

// ----------------------------- Config.gs -----------------------------

/**
 * Constantes del proyecto. Los IDs de los sheets NO son secretos (solo quien
 * tiene permiso puede abrirlos). El token secreto vive en Script Properties.
 */

const SHEET_COMPARTIDO_ID = '19P7CPBqHj_VhZXUBFJDswVSKfDmyxgukBUW3JsHHYyQ';
const SHEET_FRAN_ID = '1dPGpzqAESgG5OV9hDjPY3jMUmTovZxpL1pToOlPAyV8';

const TAB = {
  AMBOS: 'Detalle Ambos',
  CAMILA: 'Detalle Camila',
  FRAN: 'Gastos Fran',           // en Cuentas Esp
  AHORROS: 'Ahorros ESP',        // en Cuentas Esp (solo Fran)
  MOVIMIENTOS: 'Movimientos',
  CONFIG: 'Config',
  FIJOS: 'Fijos',
  PPTO: 'PPTO',
  INGRESOS: 'Ingresos',
  VIAJES: 'CATEG VIAJES',        // opcional: a qué viaje pertenece cada gasto viejo de Viajes
};

// Tabs donde se copian los gastos (definida aquí para no depender del orden de carga de archivos).
const TABS_DESTINO = [TAB.AMBOS, TAB.CAMILA, TAB.FRAN];

const MOV_COLS = [
  'id', 'creado_en', 'cargado_por', 'tipo', 'fecha', 'importe_eur',
  'categoria_app', 'categoria_excel', 'subcategoria_excel', 'detalle',
  'forma_pago', 'personal_o_compartido', 'pagado_por', 'pct_fran', 'pct_cami',
  'fijo_o_variable', 'tipo_ingreso', 'destino', 'estado', 'editado_en',
  'hacia',   // solo para tipo Movimiento (transferencia entre cuentas): forma_pago = desde, hacia = destino
];

/* ---------- Movimientos entre cuentas (transferencias) ---------- */
// Cuentas y combinaciones permitidas "Desde>Hacia" (las elegidas por Fran el 15-12-2026).
// No son gasto ni ingreso: quedan solo en la tab Movimientos.
const CUENTAS_TRANSF = [
  'Fran Santander', 'Fran Revolut', 'Fran Cash', 'Fran Trade Republic',
  'Cami Santander', 'Cami Revolut', 'Cami Cash', 'Cami MyInvestor',
  'Sabadell', 'Revolut compartido', 'Cash compartido',
];
const PARES_TRANSF = (function () {
  const ida = (a, b) => [a + '>' + b];
  const ambas = (a, b) => [a + '>' + b, b + '>' + a];
  return [].concat(
    // A. Personal → compartido
    ida('Fran Santander', 'Sabadell'), ida('Fran Revolut', 'Sabadell'), ida('Fran Cash', 'Cash compartido'), ida('Fran Cash', 'Sabadell'),
    ida('Cami Santander', 'Sabadell'), ida('Cami Revolut', 'Sabadell'), ida('Cami Cash', 'Cash compartido'), ida('Cami Cash', 'Sabadell'),
    ida('Fran Santander', 'Revolut compartido'), ida('Fran Revolut', 'Revolut compartido'),
    ida('Cami Santander', 'Revolut compartido'), ida('Cami Revolut', 'Revolut compartido'),
    // B. Compartido → personal
    ida('Sabadell', 'Fran Santander'), ida('Sabadell', 'Fran Revolut'), ida('Sabadell', 'Cami Santander'), ida('Sabadell', 'Cami Revolut'),
    ida('Cash compartido', 'Fran Cash'), ida('Cash compartido', 'Cami Cash'),
    ida('Revolut compartido', 'Fran Santander'), ida('Revolut compartido', 'Fran Revolut'),
    ida('Revolut compartido', 'Cami Santander'), ida('Revolut compartido', 'Cami Revolut'),
    // C. Dentro de lo compartido
    ambas('Sabadell', 'Cash compartido'), ambas('Sabadell', 'Revolut compartido'), ambas('Revolut compartido', 'Cash compartido'),
    // D. Entre Fran y Cami
    ambas('Fran Santander', 'Cami Santander'), ambas('Fran Revolut', 'Cami Revolut'), ambas('Fran Cash', 'Cami Cash'),
    // E. Entre las cuentas de cada uno
    ambas('Fran Santander', 'Fran Cash'), ambas('Fran Santander', 'Fran Revolut'), ambas('Fran Santander', 'Fran Trade Republic'),
    ambas('Cami Santander', 'Cami Cash'), ambas('Cami Santander', 'Cami Revolut'), ambas('Cami Santander', 'Cami MyInvestor')
  );
})();

const FIJOS_COLS = [
  'activo', 'descripcion', 'importe', 'categoria_app', 'personal_o_compartido',
  'pagado_por', 'forma_pago', 'dia_del_mes',
];

const DETALLE_HEADERS = ['Categoria Principal', 'Subcategoría', 'Detalle', 'Periodo', 'Valor', 'AÑO', 'MES'];
const ID_APP_HEADER = 'id_app';
const TZ = 'Europe/Madrid';

/* ---------- Datos iniciales de la tab Config (solo se usan en setup) ---------- */

// categoria_app, categoria_excel, subcategoria_excel, fijo_o_variable, orden, icono, mostrar, padre
// mostrar = 'grupo' → botón de categoría principal (categoria_app es su nombre corto en la app)
// mostrar = 'sub'   → subcategoría; 'padre' es el nombre corto de su grupo. categoria_app = lo que se guarda.
// mostrar = 'oculta'→ existe pero no se muestra.
const CONFIG_CATEGORIAS_INICIALES = [
  ['Vivienda', 'Vivienda_y_Servicios', '', '', 1, '🏠', 'grupo', ''],
  ['Alimentación', 'Alimentación', '', '', 2, '🛒', 'grupo', ''],
  ['Transporte', 'Transporte', '', '', 3, '🚇', 'grupo', ''],
  ['Cuidado personal', 'Cuidado_Personal_y_Bienestar', '', '', 4, '🧴', 'grupo', ''],
  ['Educación', 'Educación', '', '', 5, '📚', 'grupo', ''],
  ['Ocio', 'Ocio_y_Entretenimiento', '', '', 6, '🍻', 'grupo', ''],
  ['Viajes', 'Viajes_Eventos_Otros', '', '', 7, '✈️', 'grupo', ''],
  ['Otros', 'Viajes_Eventos_Otros', '', '', 8, '🎲', 'grupo', ''],

  ['Alquiler', 'Vivienda_y_Servicios', 'Alquiler', 'Fijo', 11, '🏠', 'sub', 'Vivienda'],
  ['Servicios', 'Vivienda_y_Servicios', 'Servicios', 'Variable', 12, '💡', 'sub', 'Vivienda'],
  ['Internet y Movil', 'Vivienda_y_Servicios', 'Internet y Movil', 'Fijo', 13, '📱', 'sub', 'Vivienda'],
  ['Suscripciones', 'Vivienda_y_Servicios', 'Suscripciones', 'Fijo', 14, '📺', 'sub', 'Vivienda'],
  ['Impuestos', 'Vivienda_y_Servicios', 'Impuestos', 'Variable', 15, '🧾', 'sub', 'Vivienda'],
  ['Hogar compras y mantenimiento', 'Vivienda_y_Servicios', 'Hogar compras y mantenimiento', 'Variable', 16, '🛋️', 'sub', 'Vivienda'],
  ['Muebles IKEA cuotas', 'Vivienda_y_Servicios', 'Muebles IKEA cuotas', 'Fijo', 17, '🪑', 'sub', 'Vivienda'],

  ['Supermercado', 'Alimentación', 'Supermercado', 'Variable', 21, '🛒', 'sub', 'Alimentación'],
  ['Delivery', 'Alimentación', 'Delivery', 'Variable', 22, '🛵', 'sub', 'Alimentación'],

  ['Transporte público', 'Transporte', 'Transporte público', 'Variable', 31, '🚇', 'sub', 'Transporte'],
  ['Uber,etc', 'Transporte', 'Uber,etc', 'Variable', 32, '🚕', 'sub', 'Transporte'],

  ['Cuidado Personal', 'Cuidado_Personal_y_Bienestar', 'Cuidado Personal', 'Variable', 41, '💇', 'sub', 'Cuidado personal'],
  ['Deporte', 'Cuidado_Personal_y_Bienestar', 'Deporte', 'Fijo', 42, '🏋️', 'sub', 'Cuidado personal'],
  ['Salud', 'Cuidado_Personal_y_Bienestar', 'Salud', 'Variable', 43, '💊', 'sub', 'Cuidado personal'],
  ['Ropa y calzado', 'Cuidado_Personal_y_Bienestar', 'Ropa y calzado', 'Variable', 44, '👕', 'sub', 'Cuidado personal'],

  ['Educación', 'Educación', 'Educación', 'Variable', 51, '📚', 'sub', 'Educación'],

  ['Food & Drinks', 'Ocio_y_Entretenimiento', 'Food & Drinks', 'Variable', 61, '🍻', 'sub', 'Ocio'],
  ['Cafe', 'Ocio_y_Entretenimiento', 'Cafe', 'Variable', 62, '☕', 'sub', 'Ocio'],
  ['Entretenimiento', 'Ocio_y_Entretenimiento', 'Entretenimiento', 'Variable', 63, '🎬', 'sub', 'Ocio'],

  ['Regalos', 'Viajes_Eventos_Otros', 'Regalos', 'Variable', 71, '🎁', 'sub', 'Otros'],
  ['Eventos especiales', 'Viajes_Eventos_Otros', 'Eventos especiales', 'Variable', 72, '🎉', 'sub', 'Otros'],
  ['Otros', 'Viajes_Eventos_Otros', 'Otros', 'Variable', 74, '🎲', 'sub', 'Otros'],
  ['Imprevistos', 'Viajes_Eventos_Otros', 'Imprevistos', 'Variable', 75, '⚠️', 'sub', 'Otros'],

  // Viajes: cada viaje es una subcategoría (mostrar = "viaje"). En las tabs Detalle se guardan con
  // Subcategoría "Viajes" (PPTO y tablas dinámicas intactas) y el viaje al inicio del Detalle: "TFE 26 · …".
  // "Viajes" (oculta) queda para los movimientos viejos sin viaje.
  ['Viajes', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 80, '✈️', 'oculta', 'Viajes'],
  ['VNZ 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 81, '✈️', 'viaje', 'Viajes'],
  ['BLX 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 82, '✈️', 'viaje', 'Viajes'],
  ['ARG 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 83, '✈️', 'viaje', 'Viajes'],
  ['LNZ 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 84, '✈️', 'viaje', 'Viajes'],
  ['FRA 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 85, '✈️', 'viaje', 'Viajes'],
  ['TFE 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 86, '✈️', 'viaje', 'Viajes'],
  ['EGP 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 87, '✈️', 'viaje', 'Viajes'],
  ['ROM 26', 'Viajes_Eventos_Otros', 'Viajes', 'Variable', 88, '✈️', 'viaje', 'Viajes'],
];

// Nombres de la versión anterior de la app → subcategoría nueva (para móviles sin actualizar y datos viejos).
const ALIAS_CATEGORIAS = {
  'Comida': 'Delivery', 'Salidas': 'Food & Drinks', 'Ropa': 'Ropa y calzado', 'Hogar': 'Hogar compras y mantenimiento',
  'Gym': 'Deporte', 'Viaje': 'Viajes', 'Random': 'Otros', 'Uber/taxi': 'Uber,etc', 'Servicios de Casa': 'Servicios',
  'Subscripciones': 'Suscripciones', 'Celular': 'Internet y Movil', 'IKEA cuotas': 'Muebles IKEA cuotas',
  'Transporte': 'Transporte público',
};

// forma_pago, orden_fran, orden_cami  (vacío = esa persona no la ve)
const CONFIG_FORMAS_PAGO_INICIALES = [
  ['Santander', 1, 1], ['Revolut', 2, 4], ['Cash', 3, 3], ['Sabadell', 4, 2], ['Monedas', 5, ''],
];

// categoria_app, pct_fran, pct_cami  (excepciones a la regla "según ingresos")
const CONFIG_REPARTO_INICIAL = [
  ['Alquiler', 1, 0],
  ['Servicios', 1, 0],
];

const CONFIG_PARAMETROS_INICIALES = [
  ['tipos_ingreso', 'Sueldo,Paro,Extra-freelance,Reembolso-devolución,Intereses,Bizum'],
  ['reparto_defecto_fran', 0.6],
  ['ahorro_meta', '2027-02:33%'],
  ['ingreso_esperado_Fran', '2027-01:1040; 2027-02:2500'],
  ['ingreso_esperado_Cami', '2026-12:1850'],
  ['aporte_cuenta_comun', 1800],
  ['nota', 'Si cambias algo aquí, en la app ve a Ajustes → Recargar configuración'],
];

// activo, descripcion, importe, categoria_app, personal_o_compartido, pagado_por, forma_pago, dia_del_mes
const FIJOS_INICIALES = [
  [false, 'Alquiler', 1055, 'Alquiler', 'Compartido', 'Fran', 'Santander', 1],
  [false, 'Muebles IKEA cuotas', 140, 'Muebles IKEA cuotas', 'Compartido', 'Fran', 'Santander', 5],
  [false, 'Internet y Móvil', 25, 'Internet y Movil', 'Compartido', 'Fran', 'Santander', 5],
  [false, 'Suscripciones', 24, 'Suscripciones', 'Compartido', 'Fran', 'Revolut', 5],
  [false, 'Gym', 60, 'Deporte', 'Compartido', 'Fran', 'Santander', 1],
];

// ----------------------------- Code.gs -----------------------------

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

// ----------------------------- Movimientos.gs -----------------------------

/**
 * Alta / edición / borrado de movimientos. Idempotente por id:
 *  - Si el id no existe → se crea en Movimientos y se copia a su tab destino.
 *  - Si existe → se actualiza (y se mueve de tab destino si cambió).
 *  - estado = 'borrado' → se marca en Movimientos y se elimina la fila copiada.
 * Mandar el mismo movimiento dos veces deja exactamente el mismo resultado.
 */

/** Punto de entrada para un lote (la cola offline del móvil). Usa LockService. */
function sincronizar(items) {
  if (!Array.isArray(items)) throw new Error('items debe ser una lista');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('El sheet está ocupado, reintenta en unos segundos');
  try {
    const resultados = items.map(it => {
      try {
        return guardarMovimiento_(it);
      } catch (err) {
        return { id: it && it.id, ok: false, error: String(err && err.message || err) };
      }
    });
    SpreadsheetApp.flush();
    return resultados;
  } finally {
    lock.releaseLock();
  }
}

/** Requiere tener el lock tomado. */
function guardarMovimiento_(it) {
  if (!it || typeof it.id !== 'string' || !it.id.trim() || it.id.length > 100) {
    throw new Error('Movimiento sin id válido');
  }
  const id = it.id.trim();
  const sh = hoja_(TAB.MOVIMIENTOS);
  asegurarEncabezadosMov_(sh);
  const fila = buscarFila_(sh, id, 1);
  const previo = fila > 0 ? filaAObjeto_(sh.getRange(fila, 1, 1, MOV_COLS.length).getValues()[0]) : null;
  const ahora = new Date().toISOString();

  if (previo && previo.estado === 'borrado') {
    return { id, ok: true, estado: 'borrado', destino: '', nota: 'ya estaba borrado' };
  }
  if (!previo && it.estado === 'borrado') {
    return { id, ok: true, estado: 'borrado', destino: '', nota: 'no existía' };
  }
  if (previo && previo.editado_en && it.editado_en && String(it.editado_en) < String(previo.editado_en)) {
    return { id, ok: true, estado: previo.estado, destino: previo.destino, nota: 'versión antigua ignorada' };
  }

  let rec;
  if (it.estado === 'borrado') {
    rec = Object.assign({}, previo, { estado: 'borrado', editado_en: it.editado_en || ahora });
    rec.destino = sincronizarDestino_(rec); // elimina la copia
  } else {
    rec = normalizar_(it, ahora);
    rec.creado_en = previo ? previo.creado_en : (it.creado_en || ahora);
    rec.destino = sincronizarDestino_(rec);
  }

  const valores = objetoAFila_(rec);
  if (fila > 0) {
    sh.getRange(fila, 1, 1, MOV_COLS.length).setValues([valores]);
  } else {
    const nueva = sh.getLastRow() + 1;
    if (nueva > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 200);
    sh.getRange(nueva, 1, 1, MOV_COLS.length).setValues([valores]);
  }
  return { id, ok: true, estado: rec.estado, destino: rec.destino };
}

/** Valida y completa un movimiento recibido de la app. */
function normalizar_(it, ahora) {
  const personas = ['Fran', 'Cami'];
  const tipo = ['Ingreso', 'Movimiento'].indexOf(it.tipo) >= 0 ? it.tipo : 'Gasto';
  const importe = Math.round(num_(it.importe_eur) * 100) / 100;
  if (!(importe > 0)) throw new Error('Importe inválido');
  const fecha = fmtFecha_(parseFecha_(it.fecha));
  const cargado = ['Fran', 'Cami', 'Auto'].indexOf(it.cargado_por) >= 0 ? it.cargado_por : null;
  if (!cargado) throw new Error('cargado_por inválido');

  const rec = {
    id: it.id.trim(), creado_en: '', cargado_por: cargado, tipo, fecha, importe_eur: importe,
    categoria_app: '', categoria_excel: '', subcategoria_excel: '',
    detalle: String(it.detalle || '').trim().slice(0, 200),
    forma_pago: String(it.forma_pago || '').trim(),
    personal_o_compartido: '', pagado_por: '', pct_fran: '', pct_cami: '',
    fijo_o_variable: '', tipo_ingreso: '', destino: '', estado: 'activo',
    editado_en: it.editado_en || ahora, hacia: '',
  };

  if (tipo === 'Movimiento') {
    const desde = String(it.forma_pago || '').trim(), hacia = String(it.hacia || '').trim();
    if (PARES_TRANSF.indexOf(desde + '>' + hacia) < 0) throw new Error('Movimiento no permitido: ' + desde + ' → ' + hacia);
    rec.forma_pago = desde;
    rec.hacia = hacia;
    rec.pagado_por = cargado === 'Auto' ? 'Fran' : cargado;
    return rec;
  }

  if (tipo === 'Ingreso') {
    rec.tipo_ingreso = String(it.tipo_ingreso || 'Sueldo').trim();
    rec.pagado_por = personas.indexOf(it.pagado_por) >= 0 ? it.pagado_por : (cargado === 'Auto' ? 'Fran' : cargado);
    rec.personal_o_compartido = 'Personal';
    return rec;
  }

  const cat = categoriaPorNombre_(it.categoria_app);
  if (!cat) throw new Error('Categoría desconocida: ' + it.categoria_app);
  rec.categoria_app = cat.categoria_app;
  rec.categoria_excel = cat.categoria_excel;
  rec.subcategoria_excel = cat.subcategoria_excel;
  rec.fijo_o_variable = ['Fijo', 'Variable', 'Cuotas'].indexOf(it.fijo_o_variable) >= 0
    ? it.fijo_o_variable : cat.fijo_o_variable;
  rec.personal_o_compartido = it.personal_o_compartido === 'Compartido' ? 'Compartido' : 'Personal';
  rec.pagado_por = personas.indexOf(it.pagado_por) >= 0 ? it.pagado_por : (cargado === 'Auto' ? 'Fran' : cargado);

  if (rec.personal_o_compartido === 'Compartido') {
    let pf = it.pct_fran === '' || it.pct_fran === undefined || it.pct_fran === null ? NaN : num_(it.pct_fran);
    let pc = it.pct_cami === '' || it.pct_cami === undefined || it.pct_cami === null ? NaN : num_(it.pct_cami);
    if (pf > 1 || pc > 1) { pf = pf / 100; pc = pc / 100; } // aceptar 60 / 40
    if (isNaN(pf) || isNaN(pc) || Math.abs(pf + pc - 1) > 0.011) {
      const r = repartoPara_(rec.categoria_app, rec.fecha);
      pf = r.fran; pc = r.cami;
    }
    rec.pct_fran = Math.round(pf * 1000) / 1000;
    rec.pct_cami = Math.round(pc * 1000) / 1000;
  }
  return rec;
}

/* ============================ Copia en la tab destino ============================ */

function destinoPara_(rec) {
  if (rec.tipo !== 'Gasto' || rec.estado === 'borrado') return null;
  if (rec.personal_o_compartido === 'Compartido') return TAB.AMBOS;
  return rec.pagado_por === 'Cami' ? TAB.CAMILA : TAB.FRAN;
}

/**
 * Deja la copia del movimiento solo donde corresponde. Devuelve "Tab!fila" o ''.
 */
function sincronizarDestino_(rec) {
  const destino = destinoPara_(rec);
  let existente = null;

  TABS_DESTINO.forEach(nombre => {
    const sh = hoja_(nombre);
    const idCol = colIdApp_(sh);
    const filas = buscarFilas_(sh, rec.id, idCol).sort((a, b) => b - a); // de abajo hacia arriba
    filas.forEach((f, i) => {
      const esLaQueSeQueda = nombre === destino && !existente && i === filas.length - 1;
      if (esLaQueSeQueda) existente = { sh, fila: f, idCol };
      else sh.deleteRow(f);
    });
  });

  if (!destino) return '';
  if (existente) {
    escribirFilaDetalle_(existente.sh, existente.fila, rec, existente.idCol, false);
    return destino + '!' + existente.fila;
  }
  const sh = hoja_(destino);
  const idCol = colIdApp_(sh);
  const fila = primeraFilaLibre_(sh);
  escribirFilaDetalle_(sh, fila, rec, idCol, true);
  return destino + '!' + fila;
}

function escribirFilaDetalle_(sh, fila, rec, idCol, nueva) {
  const fecha = parseFecha_(rec.fecha); // solo para AÑO/MES si no hay fórmulas
  let texto = rec.detalle || rec.categoria_app;
  // Viajes: el viaje va al inicio del Detalle ("TFE 26 · cabify ida"); la Subcategoría sigue siendo "Viajes"
  const cat = categoriaPorNombre_(rec.categoria_app);
  if (cat && cat.mostrar === 'viaje' && rec.detalle) texto = cat.categoria_app + ' · ' + rec.detalle;
  if (rec.forma_pago) texto += ' [' + rec.forma_pago + ']';

  if (nueva && fila > 2) {
    sh.getRange(fila - 1, 1, 1, 7).copyTo(sh.getRange(fila, 1, 1, 7), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  }
  // "Periodo" (D) en las tabs Detalle es SIEMPRE el día 1 del mes (las tablas dinámicas agrupan por ese valor).
  // Se escribe como texto ISO para que Sheets lo convierta a una fecha entera, sin hora ni zona horaria.
  const periodo = rec.fecha.slice(0, 7) + '-01';
  sh.getRange(fila, 1, 1, 5).setValues([[rec.categoria_excel, rec.subcategoria_excel, texto, periodo, rec.importe_eur]]);

  // AÑO y MES: si la fila de arriba usa fórmulas, las replicamos; si no, escribimos el valor.
  const formulas = fila > 2 ? sh.getRange(fila - 1, 6, 1, 2).getFormulasR1C1()[0] : ['', ''];
  const anioMes = [fecha.getFullYear(), fecha.getMonth() + 1];
  [0, 1].forEach(i => {
    const celda = sh.getRange(fila, 6 + i);
    if (formulas[i]) celda.setFormulaR1C1(formulas[i]);
    else celda.setValue(anioMes[i]);
  });
  sh.getRange(fila, idCol).setNumberFormat('@').setValue(rec.id);
}

/**
 * Primera fila sin datos en A–E después de la última usada (las tabs vienen preformateadas).
 * Si quedan menos de 20 filas libres, inserta 200 filas ANTES de la primera libre: así quedan
 * dentro del rango de origen de las tablas dinámicas (TD AMBOS usa A1:E1008), que se amplía solo.
 */
function primeraFilaLibre_(sh) {
  const max = sh.getMaxRows();
  const v = sh.getRange(1, 1, max, 5).getValues();
  let ultima = 1;
  for (let r = v.length - 1; r >= 0; r--) {
    if (v[r].some(c => c !== '' && c !== null)) { ultima = r + 1; break; }
  }
  const fila = ultima + 1;
  if (fila > max) sh.insertRowsAfter(max, 200);
  else if (fila > max - 20) sh.insertRowsBefore(fila, 200);
  return fila;
}

function colIdApp_(sh) {
  _cache.idCols = _cache.idCols || {};
  const key = sh.getParent().getId() + '|' + sh.getName();
  if (_cache.idCols[key]) return _cache.idCols[key];
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const idx = head.indexOf(ID_APP_HEADER);
  if (idx < 0) throw new Error('La tab "' + sh.getName() + '" no tiene columna id_app. Ejecuta setup().');
  _cache.idCols[key] = idx + 1;
  return idx + 1;
}

/* ================================ Utilidades ================================ */

function buscarFilas_(sh, valor, col) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, col, last - 1, 1)
    .createTextFinder(valor).matchEntireCell(true).matchCase(true).findAll()
    .map(r => r.getRow());
}
function buscarFila_(sh, valor, col) {
  const f = buscarFilas_(sh, valor, col);
  return f.length ? f[0] : -1;
}

/** Agrega al final de la fila 1 los encabezados nuevos de MOV_COLS que falten (ej. 'hacia'). */
function asegurarEncabezadosMov_(sh) {
  if (_cache.movHeadOk) return;
  const head = sh.getRange(1, 1, 1, MOV_COLS.length).getValues()[0];
  MOV_COLS.forEach((c, i) => {
    if (String(head[i]).trim() === '') sh.getRange(1, i + 1).setValue(c);
    else if (String(head[i]).trim() !== c) throw new Error('Encabezado inesperado en Movimientos, columna ' + (i + 1) + ': ' + head[i]);
  });
  _cache.movHeadOk = true;
}

function filaAObjeto_(fila) {
  const o = {};
  MOV_COLS.forEach((c, i) => { o[c] = fila[i]; });
  o.fecha = fmtFecha_(o.fecha);
  o.creado_en = fmtFechaHora_(o.creado_en);
  o.editado_en = fmtFechaHora_(o.editado_en);
  return o;
}

function objetoAFila_(o) {
  return MOV_COLS.map(c => {
    if (c === 'fecha') return parseFecha_(o.fecha);
    const v = o[c];
    return v === undefined || v === null ? '' : v;
  });
}

/* ================================ Listado ================================ */

function listarMovimientos_(limite) {
  const sh = hoja_(TAB.MOVIMIENTOS);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const filas = sh.getRange(2, 1, last - 1, MOV_COLS.length).getValues()
    .filter(f => f[0] !== '')
    .map(filaAObjeto_)
    .filter(o => o.estado !== 'borrado');
  filas.sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
  return filas.slice(0, Math.min(Number(limite) || 50, 200));
}

// ----------------------------- Resumen.gs -----------------------------

/**
 * Resúmenes: Mes (gastado por subcategoría vs presupuesto y vs el mes anterior) y
 * Año (año vs mismos meses del año anterior y presupuesto anual = mensual × 12).
 * Leen las tabs Detalle (incluye lo cargado a mano, no solo lo de la app).
 */

function norm_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}
const r2_ = n => Math.round(n * 100) / 100;

/** Presupuesto mensual por "Categoria Principal|Subcategoría" (tab PPTO). */
function leerPpto_() {
  if (_cache.ppto) return _cache.ppto;
  const ppto = {};
  const vp = hoja_(TAB.PPTO).getDataRange().getValues();
  for (let r = 1; r < vp.length; r++) {
    const [cat, sub, tipo, comp, pers] = vp[r];
    if (!String(cat).trim() || !String(sub).trim()) continue;
    ppto[norm_(cat) + '|' + norm_(sub)] = {
      categoria_excel: String(cat).trim(), subcategoria_excel: String(sub).trim(),
      tipo: String(tipo).trim(), compartido: num_(comp), personal: num_(pers),
    };
  }
  _cache.ppto = ppto;
  return ppto;
}

/** Nombre e icono de la app por "Categoria Principal|Subcategoría" (sin grupos ni viajes). */
function etiquetas_() {
  const et = {};
  leerConfig_().categorias.filter(c => c.mostrar !== 'grupo' && c.mostrar !== 'viaje').forEach(c => {
    const k = norm_(c.categoria_excel) + '|' + norm_(c.subcategoria_excel);
    if (!et[k]) et[k] = { nombre: c.categoria_app, icono: c.icono };
  });
  return et;
}

/** Movimientos de la app por id (para dar fecha exacta y quién cargó cada fila de las tabs Detalle). */
function movsPorId_() {
  if (_cache.movs) return _cache.movs;
  const sh = hoja_(TAB.MOVIMIENTOS);
  const last = sh.getLastRow();
  const filas = last >= 2 ? sh.getRange(2, 1, last - 1, MOV_COLS.length).getValues().map(filaAObjeto_) : [];
  const porId = {};
  filas.forEach(o => { if (o.id) porId[o.id] = o; });
  _cache.movs = { filas, porId };
  return _cache.movs;
}

/** Filas de una tab Detalle: { k, cat, sub, detalle, importe, y, m, id }. */
function leerDetalle_(nombreTab) {
  _cache.det = _cache.det || {};
  if (_cache.det[nombreTab]) return _cache.det[nombreTab];
  const out = [];
  const sh = hoja_(nombreTab);
  const last = sh.getLastRow();
  if (last >= 2) {
    const idCol = colIdApp_(sh);
    let periodos = null; // texto del Periodo tal como se ve ("mar-25"), solo si hace falta
    sh.getRange(2, 1, last - 1, Math.max(7, idCol)).getValues().forEach((f, n) => {
      if (!String(f[0]).trim() && !String(f[1]).trim()) return;
      let y = Number(f[5]), m = Number(f[6]);
      if (!y || !m) {
        // Filas viejas sin AÑO/MES: se toman del Periodo. Primero el texto visible (Sheets puede
        // haber convertido "mar-25" en el 25 de marzo de otro año), después la fecha.
        periodos = periodos || sh.getRange(2, 4, last - 1, 1).getDisplayValues();
        const p = mesAnio_(periodos[n][0]) || (f[3] instanceof Date ? mesAnio_(f[3]) : null);
        if (p) { y = p.y; m = p.m; }
      }
      if (!y || !m) return;
      out.push({
        k: norm_(f[0]) + '|' + norm_(f[1]), cat: String(f[0]).trim(), sub: String(f[1]).trim(),
        detalle: String(f[2] || '').trim(), importe: num_(f[4]), y, m,
        id: String(f[idCol - 1] || '').trim(),
      });
    });
  }
  _cache.det[nombreTab] = out;
  return out;
}

/* ===================== Viajes (prefijo o tab CATEG VIAJES) ===================== */

const MESES_ES_ = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, set: 9, oct: 10, nov: 11, dic: 12 };

/** Nombre "Lugar aa" de la tab CATEG VIAJES → nombre del viaje en la app. */
const ALIAS_VIAJES_ = {
  'venecia + eslovenia 26': 'VNZ 26', 'bel + lux 26': 'BLX 26', 'argentina 26': 'ARG 26',
  'lanzarote 26': 'LNZ 26', 'costa azul, fr 26': 'FRA 26', 'tenerife 26': 'TFE 26', 'egipto 26': 'EGP 26',
};

/** "dic-24", "sept-26" o una fecha → { y, m }; null si no se entiende. */
function mesAnio_(v) {
  if (v instanceof Date) return { y: v.getFullYear(), m: v.getMonth() + 1 };
  const t = norm_(v).match(/^([a-z]+)\.?[\s\-\/]*(\d{2,4})$/);
  if (!t) return null;
  const m = MESES_ES_[t[1].slice(0, 4)] || MESES_ES_[t[1].slice(0, 3)];
  let y = Number(t[2]);
  if (y < 100) y += 2000;
  return m ? { y, m } : null;
}

const tabDeTipo_ = tipo => {
  const t = norm_(tipo);
  return t.indexOf('cami') >= 0 ? TAB.CAMILA : t.indexOf('fran') >= 0 ? TAB.FRAN : TAB.AMBOS;
};
const claveFila_ = (tab, y, m, detalle, importe) => [tab, y, m, norm_(detalle), Math.round(importe * 100)].join('|');

/**
 * Tab CATEG VIAJES (copia de las filas de Viajes con LUGAR, MES AÑO del viaje y TIPO).
 * Devuelve { porFila: {clave de la fila → viaje}, info: {viaje → {y, m}}, filas }.
 */
function categViajes_() {
  if (_cache.cv) return _cache.cv;
  const out = { porFila: {}, info: {}, filas: 0 };
  const sh = ssCompartido_().getSheetByName(TAB.VIAJES);
  if (sh && sh.getLastRow() >= 2) {
    const rango = sh.getRange(2, 1, sh.getLastRow() - 1, 10);
    // MES AÑO se lee como texto ("dic-24"): Sheets a veces lo convierte en fecha (24 de diciembre)
    const textos = rango.getDisplayValues();
    rango.getValues().forEach((f, n) => {
      const lugar = String(f[7] || '').trim();
      if (!lugar) return;
      let y = Number(f[5]), m = Number(f[6]);
      if (!y || !m) { const p = mesAnio_(f[3]); if (p) { y = p.y; m = p.m; } }
      if (!y || !m) return;
      const viaje = mesAnio_(textos[n][8]) || mesAnio_(f[8]) || { y, m };
      const crudo = lugar + ' ' + String(viaje.y).slice(-2);
      const nombre = ALIAS_VIAJES_[norm_(crudo)] || crudo;
      out.porFila[claveFila_(tabDeTipo_(f[9]), y, m, f[2], num_(f[4]))] = nombre;
      out.filas++;
      const i = out.info[nombre];
      if (!i || viaje.y * 100 + viaje.m < i.y * 100 + i.m) out.info[nombre] = { y: viaje.y, m: viaje.m };
    });
  }
  _cache.cv = out;
  return out;
}

/** Viaje de una fila de Viajes: por el inicio del Detalle ("TFE 26 · …") o por la tab CATEG VIAJES; '' si no tiene. */
function viajeDeFila_(f, lista, tab) {
  const d = norm_(f.detalle);
  for (let i = 0; i < lista.length; i++) {
    const v = norm_(lista[i]);
    if (d === v || d.indexOf(v + ' ') === 0 || d.indexOf(v + '·') === 0 || d.indexOf(v + '-') === 0) return lista[i];
  }
  return categViajes_().porFila[claveFila_(tab, f.y, f.m, f.detalle, f.importe)] || '';
}

/** Suma por viaje: [{ nombre, gastado }] (los sin viaje van como "Sin viaje"). */
function porViaje_(filas, lista, tab) {
  const acc = {};
  filas.forEach(f => {
    const v = viajeDeFila_(f, lista, tab) || 'Sin viaje';
    acc[v] = (acc[v] || 0) + f.importe;
  });
  return Object.keys(acc).map(nombre => ({ nombre, gastado: r2_(acc[nombre]) }))
    .sort((a, b) => (a.nombre === 'Sin viaje') - (b.nombre === 'Sin viaje') || b.gastado - a.gastado);
}

/**
 * Viajes hechos en un año (por la fecha del viaje, no del pago): costo total con todas sus cuotas,
 * compartido + personal del usuario, y sus líneas.
 */
function viajesDelAnio_(anio, tabPersonal, lista) {
  const cv = categViajes_();
  const acc = {};
  const sumar = (tab, campo) => leerDetalle_(tab).forEach(f => {
    if (!esViajes_(f.k)) return;
    const v = viajeDeFila_(f, lista, tab);
    if (!v) return;
    const a = acc[v] = acc[v] || { nombre: v, compartido: 0, personal: 0, lineas: [] };
    a[campo] += f.importe;
    a.lineas.push({ detalle: f.detalle, importe: r2_(f.importe), y: f.y, m: f.m, de: campo });
  });
  sumar(TAB.AMBOS, 'compartido');
  sumar(tabPersonal, 'personal');
  return Object.keys(acc).map(n => {
    const a = acc[n];
    const i = cv.info[n] || {};
    const suf = n.match(/(\d{2})\s*$/);
    const y = i.y || (suf ? 2000 + Number(suf[1]) : 0);
    a.lineas.sort((p, q) => (p.y * 100 + p.m) - (q.y * 100 + q.m) || q.importe - p.importe);
    return {
      nombre: n, y, m: i.m || 0,
      compartido: r2_(a.compartido), personal: r2_(a.personal), total: r2_(a.compartido + a.personal),
      lineas: a.lineas,
    };
  }).filter(v => v.y === anio)
    .sort((p, q) => (p.m || 13) - (q.m || 13) || q.total - p.total);
}

const esViajes_ = k => k === norm_('Viajes_Eventos_Otros') + '|' + norm_('Viajes');

/* ================================ Mes ================================ */

function resumenMes_(mes, usuario) {
  const hoy = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  mes = /^\d{4}-\d{2}$/.test(String(mes || '')) ? mes : hoy;
  const anio = Number(mes.slice(0, 4));
  const nMes = Number(mes.slice(5, 7));
  const prevY = nMes === 1 ? anio - 1 : anio, prevM = nMes === 1 ? 12 : nMes - 1;
  usuario = usuario === 'Cami' ? 'Cami' : 'Fran';

  const ppto = leerPpto_();
  const etiquetas = etiquetas_();
  const { filas: filasMov, porId: movs } = movsPorId_();
  const viajes = viajes_();

  const armar = (nombreTab, campoPpto) => {
    const act = {}, ant = {};
    leerDetalle_(nombreTab).forEach(f => {
      if (f.y === anio && f.m === nMes) (act[f.k] = act[f.k] || []).push(f);
      else if (f.y === prevY && f.m === prevM) (ant[f.k] = ant[f.k] || []).push(f);
    });
    const keys = {};
    Object.keys(act).concat(Object.keys(ant)).forEach(k => { keys[k] = true; });
    Object.keys(ppto).forEach(k => { if (ppto[k][campoPpto] > 0) keys[k] = true; });
    const suma = arr => r2_((arr || []).reduce((s, f) => s + f.importe, 0));

    const filas = Object.keys(keys).map(k => {
      const a = act[k] || [], p = ppto[k];
      const base = a[0] || (ant[k] || [])[0];
      const et = etiquetas[k];
      const movimientos = a.map(f => {
        const mv = f.id ? movs[f.id] : null;
        return {
          id: mv ? f.id : '',
          detalle: f.detalle,
          importe: r2_(f.importe),
          fecha: mv ? mv.fecha : '',            // vacío = cargado a mano en el sheet (solo tiene el mes)
          cargado_por: mv ? mv.cargado_por : '',
          pagado_por: mv ? mv.pagado_por : '',
        };
      }).sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)) || y.importe - x.importe);
      const fila = {
        categoria_excel: base ? base.cat : p.categoria_excel,
        subcategoria_excel: base ? base.sub : p.subcategoria_excel,
        nombre: et ? et.nombre : (base ? base.sub : p.subcategoria_excel),
        icono: et ? et.icono : '',
        gastado: suma(a),
        anterior: suma(ant[k]),
        ppto: p ? p[campoPpto] : 0,
        movimientos,
      };
      if (esViajes_(k) && a.length) fila.viajes = porViaje_(a, viajes, nombreTab);
      return fila;
    });
    filas.sort((a, b) => b.gastado - a.gastado || b.ppto - a.ppto || b.anterior - a.anterior);
    return filas;
  };

  const compartido = armar(TAB.AMBOS, 'compartido');
  const personal = armar(usuario === 'Cami' ? TAB.CAMILA : TAB.FRAN, 'personal');
  const tot = (arr, campo) => r2_(arr.reduce((s, f) => s + f[campo], 0));

  // Ingresos del mes (desde Movimientos)
  let ingresosTotal = 0, ingresosUsuario = 0;
  filasMov.forEach(o => {
    if (o.tipo !== 'Ingreso' || o.estado === 'borrado' || String(o.fecha).slice(0, 7) !== mes) return;
    ingresosTotal += num_(o.importe_eur);
    if (o.pagado_por === usuario) ingresosUsuario += num_(o.importe_eur);
  });

  return {
    mes, usuario, mesAnterior: prevY + '-' + String(prevM).padStart(2, '0'),
    compartido, personal,
    totales: {
      compartido: tot(compartido, 'gastado'), compartidoPpto: tot(compartido, 'ppto'), compartidoAnterior: tot(compartido, 'anterior'),
      personal: tot(personal, 'gastado'), personalPpto: tot(personal, 'ppto'), personalAnterior: tot(personal, 'anterior'),
      ingresos: r2_(ingresosTotal),
      ingresosUsuario: r2_(ingresosUsuario),
    },
  };
}

/* ================================ Año ================================ */

/**
 * Año elegido vs los MISMOS meses del año anterior (si es el año en curso, hasta el mes actual;
 * si es un año pasado, el año completo). Presupuesto anual = presupuesto mensual × 12.
 */
function resumenAnio_(anio, usuario) {
  const hoy = new Date();
  const anioHoy = Number(Utilities.formatDate(hoy, TZ, 'yyyy'));
  const mesHoy = Number(Utilities.formatDate(hoy, TZ, 'MM'));
  anio = Number(anio) || anioHoy;
  const hasta = anio === anioHoy ? mesHoy : (anio < anioHoy ? 12 : 0);
  usuario = usuario === 'Cami' ? 'Cami' : 'Fran';

  const ppto = leerPpto_();
  const etiquetas = etiquetas_();
  const viajes = viajes_();

  const armar = (nombreTab, campoPpto) => {
    const act = {}, ant = {};
    leerDetalle_(nombreTab).forEach(f => {
      if (f.m > hasta) return;
      if (f.y === anio) (act[f.k] = act[f.k] || []).push(f);
      else if (f.y === anio - 1) (ant[f.k] = ant[f.k] || []).push(f);
    });
    const keys = {};
    Object.keys(act).concat(Object.keys(ant)).forEach(k => { keys[k] = true; });
    Object.keys(ppto).forEach(k => { if (ppto[k][campoPpto] > 0) keys[k] = true; });
    const porMes = arr => {
      const v = Array(12).fill(0);
      (arr || []).forEach(f => { v[f.m - 1] += f.importe; });
      return v.map(r2_);
    };
    const suma = arr => r2_((arr || []).reduce((s, f) => s + f.importe, 0));

    const filas = Object.keys(keys).map(k => {
      const a = act[k] || [], p = ppto[k];
      const base = a[0] || (ant[k] || [])[0];
      const et = etiquetas[k];
      const mensual = p ? p[campoPpto] : 0;
      const fila = {
        categoria_excel: base ? base.cat : p.categoria_excel,
        subcategoria_excel: base ? base.sub : p.subcategoria_excel,
        nombre: et ? et.nombre : (base ? base.sub : p.subcategoria_excel),
        icono: et ? et.icono : '',
        gastado: suma(a),
        anterior: suma(ant[k]),
        ppto: r2_(mensual * 12),
        pptoMensual: mensual,
        meses: porMes(a),
        mesesAnterior: porMes(ant[k]),
        n: a.length,
      };
      if (esViajes_(k) && a.length) fila.viajes = porViaje_(a, viajes, nombreTab);
      return fila;
    });
    filas.sort((a, b) => b.gastado - a.gastado || b.ppto - a.ppto || b.anterior - a.anterior);
    return filas;
  };

  const tabPersonal = usuario === 'Cami' ? TAB.CAMILA : TAB.FRAN;
  const compartido = armar(TAB.AMBOS, 'compartido');
  const personal = armar(tabPersonal, 'personal');
  const tot = (arr, campo) => r2_(arr.reduce((s, f) => s + f[campo], 0));

  return {
    anio, usuario, hasta,
    compartido, personal,
    viajes: viajesDelAnio_(anio, tabPersonal, viajes),
    totales: {
      compartido: tot(compartido, 'gastado'), compartidoPpto: tot(compartido, 'ppto'), compartidoAnterior: tot(compartido, 'anterior'),
      personal: tot(personal, 'gastado'), personalPpto: tot(personal, 'ppto'), personalAnterior: tot(personal, 'anterior'),
    },
  };
}

// ----------------------------- Presupuesto.gs -----------------------------

/**
 * Presupuesto del mes de UNA persona (cada uno ve solo lo suyo):
 *   tus ingresos (cobrados + a cobrar)
 *   − fijos − variables (tu parte de lo compartido + lo personal)
 *   − gustos compartidos (tu parte) − gustos personales
 *   − ahorro compartido − ahorro personal (meta, p. ej. 33 % desde 2027-02)
 *   = disponible para seguir gastando.
 *
 * Parámetros en la tab Config (clave / valor). Formato "AAAA-MM:valor; AAAA-MM:valor":
 * cada valor rige desde ese mes en adelante (un número solo rige siempre).
 *   ahorro_meta            → "2027-02:33%"
 *   ingreso_esperado_Fran  → "2027-01:1040; 2027-02:2500"
 *   ingreso_esperado_Cami  → "2026-12:1850"
 *   aporte_cuenta_comun    → 1800  (lo que ponen entre los dos por mes para lo compartido)
 */

// Grupo de cada subcategoría (Subcategoría de las tabs Detalle). Lo que no está acá es "variable".
const GRUPO_PRESUPUESTO_ = (() => {
  const g = {};
  ['Alquiler', 'Servicios', 'Internet y Movil', 'Suscripciones', 'Impuestos', 'Muebles IKEA cuotas',
    'Supermercado', 'Transporte público', 'Deporte', 'Salud', 'Educación']
    .forEach(s => { g[norm_(s)] = 'fijo'; });
  ['Viajes', 'Food & Drinks', 'Cafe', 'Entretenimiento', 'Regalos', 'Eventos especiales', 'Delivery']
    .forEach(s => { g[norm_(s)] = 'gusto'; });
  return g;
})();
const grupoPresupuesto_ = sub => GRUPO_PRESUPUESTO_[norm_(sub)] || 'variable';

/** Valor de un parámetro "AAAA-MM:valor; …" vigente en el mes (0 si todavía no rige). */
function valorDesde_(txt, mes) {
  if (txt === '' || txt === null || txt === undefined) return 0;
  if (typeof txt === 'number') return txt;
  const s = String(txt).trim();
  if (!/\d{4}-\d{2}\s*:/.test(s)) return num_(s);
  let val = 0, desde = '';
  s.split(/[;\n]+/).forEach(parte => {
    const m = parte.trim().match(/^(\d{4}-\d{2})\s*:\s*(.+)$/);
    if (m && m[1] <= mes && m[1] >= desde) { desde = m[1]; val = num_(m[2]); }
  });
  return val;
}

/** % de los ingresos del mes de esa persona: tab Ingresos, si no los ingresos esperados, si no el último conocido. */
function pctUsuarioMes_(mes, usuario) {
  const p = leerPctIngresos_()[mes];
  if (p) return usuario === 'Cami' ? p.cami : p.fran;
  const par = leerConfig_().parametros;
  const f = valorDesde_(par.ingreso_esperado_Fran, mes), c = valorDesde_(par.ingreso_esperado_Cami, mes);
  if (f > 0 && c > 0) return Math.round((usuario === 'Cami' ? c : f) / (f + c) * 1000) / 1000;
  const r = repartoPara_('', mes + '-15');
  return usuario === 'Cami' ? r.cami : r.fran;
}

function presupuesto_(mes, usuario) {
  const hoy = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  mes = /^\d{4}-\d{2}$/.test(String(mes || '')) ? mes : hoy;
  // 'Ambos' = vista compartida: ingresos de los dos, lo compartido completo y los gastos personales de los dos
  usuario = usuario === 'Cami' || usuario === 'Ambos' ? usuario : 'Fran';
  const ambos = usuario === 'Ambos';
  const personas = ambos ? ['Fran', 'Cami'] : [usuario];
  const anio = Number(mes.slice(0, 4)), nMes = Number(mes.slice(5, 7));
  const par = leerConfig_().parametros;
  const etiquetas = etiquetas_();
  const { filas: filasMov, porId: movs } = movsPorId_();

  // ---- Ingresos de la persona (Movimientos) + lo que falta cobrar según el esperado
  const porTipo = {};
  let cobrado = 0;
  filasMov.forEach(o => {
    if (o.tipo !== 'Ingreso' || o.estado === 'borrado' || personas.indexOf(o.pagado_por) < 0) return;
    if (String(o.fecha).slice(0, 7) !== mes) return;
    const imp = num_(o.importe_eur);
    cobrado += imp;
    const t = (ambos ? o.pagado_por + ' · ' : '') + String(o.tipo_ingreso || 'Ingreso');
    porTipo[t] = (porTipo[t] || 0) + imp;
  });
  // Lo que falta cobrar se calcula por persona (si uno cobró de más no tapa lo que le falta al otro)
  let esperado = 0, aCobrar = 0;
  personas.forEach(u => {
    const esp = valorDesde_(par['ingreso_esperado_' + u], mes);
    let cob = 0;
    filasMov.forEach(o => {
      if (o.tipo === 'Ingreso' && o.estado !== 'borrado' && o.pagado_por === u && String(o.fecha).slice(0, 7) === mes) cob += num_(o.importe_eur);
    });
    esperado += esp;
    if (esp - cob >= 5) aCobrar += esp - cob;
  });
  const ingresos = cobrado + aCobrar;

  // ---- Gastos: tu parte de lo compartido + lo personal, por grupo y nombre de la app.
  // Cada línea lleva sus gastos; los compartidos aparecen siempre (aunque tu parte sea 0 €).
  const grupos = { fijo: {}, variable: {}, gusto: {} };
  const sumar = (f, campo, parte, total, quien) => {
    const grupo = grupoPresupuesto_(f.sub);
    const et = etiquetas[f.k];
    const nombre = et ? et.nombre : f.sub;
    const k = campo + '|' + norm_(nombre);
    const l = grupos[grupo][k] = grupos[grupo][k] ||
      { nombre, icono: et ? et.icono : '', de: campo, importe: 0, movs: [] };
    l.importe += parte;
    l.movs.push({ detalle: (f.detalle || nombre) + (quien ? ' (' + quien + ')' : ''), total: r2_(total), parte: r2_(parte) });
  };
  leerDetalle_(TAB.AMBOS).forEach(f => {
    if (f.y !== anio || f.m !== nMes) return;
    const mv = f.id ? movs[f.id] : null;
    let pct;
    if (ambos) pct = 1;
    else if (mv && String(mv.pct_fran) !== '' && String(mv.pct_cami) !== '') {
      pct = num_(usuario === 'Cami' ? mv.pct_cami : mv.pct_fran);
    } else {
      const et = etiquetas[f.k];
      const r = repartoPara_(et ? et.nombre : f.sub, mes + '-15');
      pct = usuario === 'Cami' ? r.cami : r.fran;
    }
    sumar(f, 'compartido', f.importe * pct, f.importe);
  });
  personas.forEach(u => leerDetalle_(u === 'Cami' ? TAB.CAMILA : TAB.FRAN).forEach(f => {
    if (f.y === anio && f.m === nMes) sumar(f, 'personal', f.importe, f.importe, ambos ? u : '');
  }));
  // Líneas de un grupo: de = 'compartido', 'personal' o ambos (fijos y variables juntan las dos)
  const lineas = (grupo, de) => {
    const porNombre = {};
    Object.keys(grupos[grupo]).forEach(k => {
      const l = grupos[grupo][k];
      if (de.indexOf(l.de) < 0) return;
      const o = porNombre[norm_(l.nombre)] = porNombre[norm_(l.nombre)] ||
        { nombre: l.nombre, icono: l.icono, compartido: 0, personal: 0, movs: [] };
      o[l.de] += l.importe;
      l.movs.forEach(m => o.movs.push(Object.assign({ de: l.de }, m)));
    });
    return Object.keys(porNombre).map(k => {
      const o = porNombre[k];
      o.compartido = r2_(o.compartido); o.personal = r2_(o.personal);
      o.importe = r2_(o.compartido + o.personal);
      o.movs.sort((a, b) => b.parte - a.parte || b.total - a.total);
      return o;
    }).sort((a, b) => b.importe - a.importe || b.movs.length - a.movs.length);
  };
  const total = ls => r2_(ls.reduce((s, l) => s + l.importe, 0));

  const fijos = lineas('fijo', ['compartido', 'personal']);
  const variables = lineas('variable', ['compartido', 'personal']);
  const gustosC = lineas('gusto', ['compartido']);
  const gustosP = lineas('gusto', ['personal']);

  // ---- Ahorro (meta % de tus ingresos): la parte "compartida" es la meta sobre tu aporte a la cuenta común
  const meta = valorDesde_(par.ahorro_meta, mes);
  const pct = ambos ? 1 : pctUsuarioMes_(mes, usuario);
  const aporte = (num_(par.aporte_cuenta_comun) || 1800) * pct;
  const ahorroTotal = r2_(meta * ingresos);
  const ahorroComp = r2_(Math.min(ahorroTotal, meta * aporte));
  const ahorroPers = r2_(ahorroTotal - ahorroComp);

  const pasos = [
    { clave: 'ingresos', nombre: 'Ingresos', tipo: 'ing', importe: r2_(ingresos),
      lineas: Object.keys(porTipo).map(t => ({ nombre: t, importe: r2_(porTipo[t]) }))
        .concat(aCobrar ? [{ nombre: 'A cobrar (estimado)', importe: r2_(aCobrar), estimado: true }] : []) },
    { clave: 'fijos', nombre: 'Fijos', tipo: 'gas', importe: total(fijos), lineas: fijos },
    { clave: 'variables', nombre: 'Variables', tipo: 'gas', importe: total(variables), lineas: variables },
    { clave: 'gustosC', nombre: 'Gustos compartidos', tipo: 'gus', importe: total(gustosC), lineas: gustosC },
    { clave: 'gustosP', nombre: 'Gustos personales', tipo: 'gus', importe: total(gustosP), lineas: gustosP },
  ];
  if (meta > 0) {
    pasos.push({ clave: 'ahorroC', nombre: 'Ahorro compartido', tipo: 'aho', importe: ahorroComp, lineas: [] });
    pasos.push({ clave: 'ahorroP', nombre: 'Ahorro personal', tipo: 'aho', importe: ahorroPers, lineas: [] });
  }
  const gastado = pasos.slice(1).reduce((s, p) => s + p.importe, 0);

  return {
    mes, usuario,
    ingresos: { cobrado: r2_(cobrado), aCobrar: r2_(aCobrar), esperado: r2_(esperado) },
    meta, pct, aporte: r2_(aporte),
    pasos,
    disponible: r2_(ingresos - gastado),
  };
}

// ----------------------------- Ahorros.gs -----------------------------

/**
 * Ahorros ESP (planilla Cuentas Esp de Fran): una fila por mes con saldos.
 * Fila 1 = tipo de cada columna (Manual / Auto / Calcular), fila 2 = encabezados.
 *
 * Desde el día 2 de cada mes (trigger diario), la fila del mes se completa así:
 *  - Manual: se deja vacía (se carga después desde la app).
 *  - Auto: se copia la fórmula de la última fila completa (relativa, R1C1).
 *  - Calcular: precio de la cripto el día 1 (USD) × cantidad × cambio USD→EUR.
 * Las cantidades NO van en el código (repo público): Script Properties
 *   AHORROS_CANT_BTC, AHORROS_CANT_ETH (y AHORROS_USD_EUR, por defecto 0.85).
 * Es idempotente: si las columnas Calcular del mes ya tienen valor, no hace nada.
 */

const AHORROS_FILA_TIPOS = 1;
const AHORROS_FILA_HEADERS = 2;
const CRIPTO_IDS = { BTC: { gecko: 'bitcoin', kraken: 'XBTUSD' }, ETH: { gecko: 'ethereum', kraken: 'ETHUSD' } };

function tipoColAhorros_(t) {
  const s = String(t || '').trim().toLowerCase();
  return s === 'manual' || s === 'auto' || s === 'calcular' ? s : '';
}

function simboloCripto_(header) {
  const m = String(header || '').trim().toUpperCase().match(/^([A-Z]+)/);
  return m && CRIPTO_IDS[m[1]] ? m[1] : '';
}

function mismoMes_(v, anio, mes) {
  return v instanceof Date && v.getFullYear() === anio && v.getMonth() + 1 === mes;
}

function vacio_(v) { return v === '' || v === null || v === undefined; }

/** Precio en USD de la cripto a las 00:00 UTC del día `dia` (Date). null si no se pudo. */
function precioCriptoUSD_(sym, dia) {
  const ids = CRIPTO_IDS[sym];
  if (!ids) return null;
  const p = n => String(n).padStart(2, '0');
  const y = dia.getFullYear(), m = dia.getMonth() + 1, d = dia.getDate();
  try {
    const r = UrlFetchApp.fetch('https://api.coingecko.com/api/v3/coins/' + ids.gecko + '/history?date=' +
      p(d) + '-' + p(m) + '-' + y + '&localization=false', { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      const usd = ((JSON.parse(r.getContentText()).market_data || {}).current_price || {}).usd;
      if (usd > 0) return usd;
    }
  } catch (e) { console.error('coingecko ' + sym + ': ' + e); }
  try {
    const t = Date.UTC(y, m - 1, d) / 1000;
    const r = UrlFetchApp.fetch('https://api.kraken.com/0/public/OHLC?pair=' + ids.kraken + '&interval=1440&since=' + (t - 1),
      { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      const res = JSON.parse(r.getContentText()).result || {};
      const k = Object.keys(res).find(x => x !== 'last');
      const vela = (res[k] || []).find(v => Number(v[0]) === t);
      if (vela && Number(vela[1]) > 0) return Number(vela[1]);
    }
  } catch (e) { console.error('kraken ' + sym + ': ' + e); }
  return null;
}

function paramsCripto_() {
  const props = PropertiesService.getScriptProperties();
  const n = k => { const v = parseFloat(String(props.getProperty(k) || '').replace(',', '.')); return isFinite(v) ? v : null; };
  return { BTC: n('AHORROS_CANT_BTC'), ETH: n('AHORROS_CANT_ETH'), usdEur: n('AHORROS_USD_EUR') || 0.85 };
}

/** Lee la tab entera y arma el contexto (tipos y encabezados de cada columna). */
function leerAhorros_() {
  const sh = hoja_(TAB.AHORROS);
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  const datos = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const tipos = datos[AHORROS_FILA_TIPOS - 1].map(tipoColAhorros_);
  const headers = datos[AHORROS_FILA_HEADERS - 1].map(h => String(h || '').trim());
  const cols = t => tipos.map((x, j) => x === t ? j : -1).filter(j => j >= 0);
  return { sh, datos, lastCol, tipos, headers, manual: cols('manual'), auto: cols('auto'), calc: cols('calcular') };
}

/** Índice (0-based en datos) de la fila del mes, o -1. */
function filaMesAhorros_(ctx, anio, mes) {
  for (let i = AHORROS_FILA_HEADERS; i < ctx.datos.length; i++) if (mismoMes_(ctx.datos[i][0], anio, mes)) return i;
  return -1;
}

/** Crea la fila del mes justo debajo del último mes (solo si es el mes siguiente). Devuelve el índice. */
function crearFilaMesAhorros_(ctx, anio, mes) {
  let ultima = -1;
  for (let i = AHORROS_FILA_HEADERS; i < ctx.datos.length; i++) if (ctx.datos[i][0] instanceof Date) ultima = i;
  if (ultima < 0) throw new Error('No encontré meses en la columna A de Ahorros ESP');
  const u = ctx.datos[ultima][0];
  const sig = new Date(u.getFullYear(), u.getMonth() + 1, 1);
  if (sig.getFullYear() !== anio || sig.getMonth() + 1 !== mes) throw new Error('Ahorros ESP: falta la fila de ' + (sig.getMonth() + 1) + '/' + sig.getFullYear() + ' antes de crear ' + mes + '/' + anio);
  const fila = ultima + 1, sh = ctx.sh;
  if (fila + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
  sh.getRange(fila, 1, 1, ctx.lastCol).copyTo(sh.getRange(fila + 1, 1, 1, ctx.lastCol), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sh.getRange(fila + 1, 1).setValue(new Date(anio, mes - 1, 1));
  while (ctx.datos.length <= fila) ctx.datos.push(new Array(ctx.lastCol).fill(''));
  ctx.datos[fila] = new Array(ctx.lastCol).fill(''); ctx.datos[fila][0] = new Date(anio, mes - 1, 1);
  return fila;
}

/** Copia a la fila las fórmulas Auto de la última fila completa de arriba. Devuelve el índice del modelo. */
function copiarFormulasAuto_(ctx, fila, escrito) {
  let modelo = -1;
  for (let i = fila - 1; i >= AHORROS_FILA_HEADERS; i--) {
    if (ctx.manual.some(j => !vacio_(ctx.datos[i][j]))) { modelo = i; break; }
  }
  if (modelo >= 0 && ctx.auto.length) {
    const formulas = ctx.sh.getRange(modelo + 1, 1, 1, ctx.lastCol).getFormulasR1C1()[0];
    ctx.auto.forEach(j => {
      if (formulas[j]) { ctx.sh.getRange(fila + 1, j + 1).setFormulaR1C1(formulas[j]); if (escrito) escrito.push(ctx.headers[j] + ' (fórmula)'); }
    });
  }
  return modelo;
}

/** Completa la fila del mes de `hoy` en Ahorros ESP (desde el día 2). */
function completarFilaAhorros_(hoy) {
  if (hoy.getDate() < 2) return { omitido: 'todavía no es día 2' };
  const anio = hoy.getFullYear(), mes = hoy.getMonth() + 1;
  const ctx = leerAhorros_();
  const { calc, auto, headers } = ctx;
  if (!calc.length && !auto.length) return { omitido: 'la fila 1 no indica Manual/Auto/Calcular' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('No se pudo tomar el lock');
  try {
    let fila = filaMesAhorros_(ctx, anio, mes);
    if (fila < 0) fila = crearFilaMesAhorros_(ctx, anio, mes);
    const n = fila + 1; // número de fila en el sheet

    if (calc.length && calc.every(j => !vacio_(ctx.datos[fila][j]))) return { omitido: 'la fila ya estaba completa', fila: n };

    const escrito = [];
    const modelo = copiarFormulasAuto_(ctx, fila, escrito);

    const pc = paramsCripto_();
    const dia1 = new Date(anio, mes - 1, 1);
    const faltan = [];
    calc.forEach(j => {
      if (!vacio_(ctx.datos[fila][j])) return;
      const sym = simboloCripto_(headers[j]);
      const cant = sym ? pc[sym] : null;
      if (!sym || !cant) { faltan.push(headers[j] + ' (sin cantidad configurada)'); return; }
      const usd = precioCriptoUSD_(sym, dia1);
      if (!usd) { faltan.push(headers[j] + ' (sin precio)'); return; }
      const eur = Math.round(usd * cant * pc.usdEur * 100) / 100;
      ctx.sh.getRange(n, j + 1).setValue(eur);
      escrito.push(headers[j] + ' = ' + eur + ' (precio ' + Math.round(usd) + ' USD)');
    });
    return { fila: n, mes: anio + '-' + String(mes).padStart(2, '0'), modelo: modelo + 1, escrito, faltan };
  } finally {
    lock.releaseLock();
  }
}

/* ============================ Patrimonio (app) ============================ */

// Valores que muestra la app (se buscan por encabezado, sin importar la columna).
const PATRIMONIO_VALORES = [
  { clave: 'patrimonio', header: 'patrimonio neto', nombre: 'Patrimonio neto' },
  { clave: 'compartido', header: 'total compartido eur', nombre: 'Total compartido' },
  { clave: 'fran', header: 'solo fran', nombre: 'Solo Fran' },
  { clave: 'cami', header: 'solo cami', nombre: 'Solo Cami' },
];

/** Columnas Manual que carga Cami (sus cuentas + Sabadell compartido); el resto, Fran. */
function duenioCampoAhorros_(header) {
  return /cami|sabadell/i.test(header) ? 'Cami' : 'Fran';
}

function numOnull_(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

function variacion_(act, ant) {
  return act === null || ant === null || ant === 0 ? null : (act - ant) / Math.abs(ant);
}

/** Lo que muestra la sección Patrimonio para un mes ('AAAA-MM'). */
function patrimonio_(mes, usuario) {
  const m = String(mes || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) throw new Error('Mes inválido');
  const anio = Number(m[1]), nmes = Number(m[2]);
  const ctx = leerAhorros_();
  const fila = filaMesAhorros_(ctx, anio, nmes);
  const prev = new Date(anio, nmes - 2, 1);
  const filaAnt = filaMesAhorros_(ctx, prev.getFullYear(), prev.getMonth() + 1);
  const filaAnio = filaMesAhorros_(ctx, anio - 1, nmes);
  const val = (i, j) => (i < 0 || j < 0 ? null : numOnull_(ctx.datos[i][j]));
  const col = h => ctx.headers.findIndex(x => x.toLowerCase() === h);

  const valores = PATRIMONIO_VALORES.map(p => {
    const j = col(p.header), v = val(fila, j);
    return { clave: p.clave, nombre: p.nombre, valor: v, mom: variacion_(v, val(filaAnt, j)), yoy: variacion_(v, val(filaAnio, j)) };
  });
  const campos = ctx.manual.map(j => ({
    col: j + 1,
    nombre: ctx.headers[j],
    moneda: /usd/i.test(ctx.headers[j]) && !/eur/i.test(ctx.headers[j]) ? 'USD' : 'EUR',
    duenio: duenioCampoAhorros_(ctx.headers[j]),
    valor: fila < 0 || vacio_(ctx.datos[fila][j]) ? null : numOnull_(ctx.datos[fila][j]),
  }));
  return {
    mes, existe: fila >= 0, valores,
    campos: campos.filter(c => c.duenio === usuario),
    faltan: campos.filter(c => c.valor === null).map(c => ({ nombre: c.nombre, duenio: c.duenio })),
  };
}

/** Guarda los valores Manual de `usuario` en la fila del mes. valores = { col: número | '' } */
function patrimonioGuardar_(mes, usuario, valores) {
  const m = String(mes || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) throw new Error('Mes inválido');
  const anio = Number(m[1]), nmes = Number(m[2]);
  const hoy = new Date();
  if (anio * 12 + nmes > hoy.getFullYear() * 12 + hoy.getMonth() + 1) throw new Error('No se puede cargar un mes futuro');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('No se pudo tomar el lock');
  try {
    const ctx = leerAhorros_();
    let fila = filaMesAhorros_(ctx, anio, nmes);
    if (fila < 0) { fila = crearFilaMesAhorros_(ctx, anio, nmes); copiarFormulasAuto_(ctx, fila); }
    Object.keys(valores || {}).forEach(k => {
      const j = Number(k) - 1;
      if (ctx.manual.indexOf(j) < 0) throw new Error('La columna ' + k + ' no es de carga manual');
      if (duenioCampoAhorros_(ctx.headers[j]) !== usuario) throw new Error(ctx.headers[j] + ' lo carga ' + duenioCampoAhorros_(ctx.headers[j]));
      const raw = valores[k];
      if (raw === '' || raw === null || raw === undefined) { ctx.sh.getRange(fila + 1, j + 1).setValue(''); return; }
      const v = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/\s|€|\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      if (!isFinite(v)) throw new Error('Valor inválido para ' + ctx.headers[j]);
      ctx.sh.getRange(fila + 1, j + 1).setValue(v);
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return patrimonio_(mes, usuario);
}

/** Para correr a mano desde el editor: completa la fila del mes actual. */
function completarAhorrosAhora() {
  const r = completarFilaAhorros_(new Date());
  console.log(JSON.stringify(r));
  return r;
}

/** Para correr a mano desde el editor: muestra lo que calcularía (sin escribir nada). */
function probarPreciosCripto() {
  const hoy = new Date(), dia1 = new Date(hoy.getFullYear(), hoy.getMonth(), 1), pc = paramsCripto_();
  const r = Object.keys(CRIPTO_IDS).map(sym => {
    const usd = precioCriptoUSD_(sym, dia1);
    return { sym, precioUSD: usd, cantidad: pc[sym], eur: usd && pc[sym] ? Math.round(usd * pc[sym] * pc.usdEur * 100) / 100 : null };
  });
  console.log(JSON.stringify(r));
  return r;
}

// ----------------------------- Fijos.gs -----------------------------

/**
 * Gastos fijos automáticos. setup() instala un trigger diario que llama a
 * generarFijosDiario(). Cada fijo activo genera un movimiento por mes con id
 * determinista "fijo-<fila>-<AAAA-MM>", así nunca se duplica.
 * Si borras ese movimiento desde la app, no se vuelve a crear ese mes.
 */

function generarFijosDiario() {
  const hoy = new Date();
  try { console.log('Ahorros ESP: ' + JSON.stringify(completarFilaAhorros_(hoy))); }
  catch (e) { console.error('Ahorros ESP: ' + e); }
  return generarFijos_(hoy);
}

function generarFijos_(hoy) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('No se pudo tomar el lock');
  try {
    const anio = hoy.getFullYear();
    const mes = hoy.getMonth() + 1;
    const ym = anio + '-' + String(mes).padStart(2, '0');
    const diasMes = new Date(anio, mes, 0).getDate();
    const mov = hoja_(TAB.MOVIMIENTOS);
    const creados = [];

    listarFijos_().forEach(f => {
      if (!f.activo) return;
      const dia = Math.min(Math.max(1, Math.round(num_(f.dia_del_mes)) || 1), diasMes);
      if (hoy.getDate() < dia) return;
      const id = 'fijo-' + f.fila + '-' + ym;
      if (buscarFila_(mov, id, 1) > 0) return;
      const r = guardarMovimiento_({
        id,
        cargado_por: 'Auto',
        tipo: 'Gasto',
        fecha: ym + '-' + String(dia).padStart(2, '0'),
        importe_eur: f.importe,
        categoria_app: f.categoria_app,
        detalle: f.descripcion,
        forma_pago: f.forma_pago,
        personal_o_compartido: f.personal_o_compartido,
        pagado_por: f.pagado_por,
        fijo_o_variable: 'Fijo',
        editado_en: new Date().toISOString(),
      });
      creados.push(r);
    });
    SpreadsheetApp.flush();
    console.log('Fijos creados: ' + JSON.stringify(creados));
    return creados;
  } finally {
    lock.releaseLock();
  }
}

function listarFijos_() {
  const sh = hoja_(TAB.FIJOS);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, FIJOS_COLS.length).getValues()
    .map((f, i) => {
      const o = { fila: i + 2 };
      FIJOS_COLS.forEach((c, j) => { o[c] = f[j]; });
      o.activo = o.activo === true || String(o.activo).toUpperCase() === 'TRUE';
      o.importe = num_(o.importe);
      return o;
    })
    .filter(o => String(o.descripcion).trim() !== '');
}

function toggleFijo_(fila, activo) {
  const sh = hoja_(TAB.FIJOS);
  fila = Number(fila);
  if (!(fila >= 2 && fila <= sh.getLastRow())) throw new Error('Fila de fijo inválida');
  sh.getRange(fila, 1).setValue(!!activo);
  return listarFijos_();
}

// ----------------------------- Setup.gs -----------------------------

/**
 * EJECUTAR UNA VEZ: setup()
 *  1. Copia de seguridad de "Detalle Ambos" y "Detalle Camila" (… respaldo AAAA-MM-DD).
 *  2. Crea las tabs Movimientos, Config y Fijos (sheet compartido) y Gastos Fran (Cuentas Esp).
 *  3. Añade la columna id_app a la derecha de lo existente en las tabs Detalle.
 *  4. Genera el token secreto (Script Properties) y lo muestra en el registro.
 *  5. Instala el trigger diario de gastos fijos.
 * Se puede ejecutar varias veces: lo que ya existe no se toca.
 */
function setup() {
  const log = [];
  respaldar_(log);
  crearMovimientos_(log);
  crearConfig_(log);
  crearFijos_(log);
  crearGastosFran_(log);
  [TAB.AMBOS, TAB.CAMILA, TAB.FRAN].forEach(t => asegurarColumnaIdApp_(hoja_(t), log));
  asegurarToken_(log);
  instalarTrigger_(log);
  SpreadsheetApp.flush();
  console.log(log.join('\n'));
  return log;
}

/** Muestra el token en el registro de ejecución (para copiarlo en la app). */
function verToken() {
  const t = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
  console.log(t ? 'Token: ' + t : 'Aún no hay token: ejecuta setup()');
}

/** Si alguna vez el token se filtra: genera uno nuevo (hay que ponerlo en los dos móviles). */
function regenerarToken() {
  PropertiesService.getScriptProperties().deleteProperty('APP_TOKEN');
  const log = [];
  asegurarToken_(log);
  console.log(log.join('\n'));
}

function respaldar_(log) {
  const ss = ssCompartido_();
  const fecha = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  [TAB.AMBOS, TAB.CAMILA].forEach(nombre => {
    const destino = nombre + ' respaldo ' + fecha;
    if (ss.getSheetByName(destino)) { log.push('Respaldo ya existe: ' + destino); return; }
    const copia = ss.getSheetByName(nombre).copyTo(ss).setName(destino);
    ss.setActiveSheet(copia);
    ss.moveActiveSheet(ss.getNumSheets());
    log.push('Respaldo creado: ' + destino);
  });
}

function nuevaTab_(ss, nombre, headers, log) {
  let sh = ss.getSheetByName(nombre);
  if (sh) { log.push('Ya existe: ' + nombre); return null; }
  sh = ss.insertSheet(nombre, ss.getNumSheets());
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e8f0fe');
  sh.setFrozenRows(1);
  log.push('Creada: ' + nombre);
  return sh;
}

function crearMovimientos_(log) {
  const sh = nuevaTab_(ssCompartido_(), TAB.MOVIMIENTOS, MOV_COLS, log);
  if (!sh) {
    // Ya existía (p. ej. creada a mano o en una ejecución anterior): completar y comprobar encabezados.
    asegurarEncabezadosMov_(hoja_(TAB.MOVIMIENTOS));
    const head = hoja_(TAB.MOVIMIENTOS).getRange(1, 1, 1, MOV_COLS.length).getValues()[0].map(h => String(h).trim());
    if (head.join('|') !== MOV_COLS.join('|')) {
      throw new Error('La tab Movimientos existe pero sus encabezados no coinciden con: ' + MOV_COLS.join(', '));
    }
    return;
  }
  const col = c => MOV_COLS.indexOf(c) + 1;
  const n = sh.getMaxRows() - 1;
  ['id', 'creado_en', 'editado_en', 'destino'].forEach(c => sh.getRange(2, col(c), n, 1).setNumberFormat('@'));
  sh.getRange(2, col('fecha'), n, 1).setNumberFormat('yyyy-mm-dd');
  sh.getRange(2, col('importe_eur'), n, 1).setNumberFormat('#,##0.00 "€"');
  sh.getRange(2, col('pct_fran'), n, 2).setNumberFormat('0%');
  sh.setColumnWidth(1, 120);
}

function crearConfig_(log) {
  const ss = ssCompartido_();
  if (ss.getSheetByName(TAB.CONFIG)) { log.push('Ya existe: ' + TAB.CONFIG); return; }
  const sh = ss.insertSheet(TAB.CONFIG, ss.getNumSheets());
  const bloques = [
    { col: 1, head: ['categoria_app', 'categoria_excel', 'subcategoria_excel', 'fijo_o_variable', 'orden', 'icono', 'mostrar', 'padre'], rows: CONFIG_CATEGORIAS_INICIALES },
    { col: 10, head: ['forma_pago', 'orden_fran', 'orden_cami'], rows: CONFIG_FORMAS_PAGO_INICIALES },
    { col: 13, head: ['reparto_categoria', 'pct_fran', 'pct_cami'], rows: CONFIG_REPARTO_INICIAL },
    { col: 17, head: ['clave', 'valor'], rows: CONFIG_PARAMETROS_INICIALES },
  ];
  bloques.forEach(b => {
    sh.getRange(1, b.col, 1, b.head.length).setValues([b.head]).setFontWeight('bold').setBackground('#e8f0fe');
    if (b.rows.length) sh.getRange(2, b.col, b.rows.length, b.head.length).setValues(b.rows);
  });
  sh.getRange(2, 14, 50, 2).setNumberFormat('0%');
  sh.setFrozenRows(1);
  sh.getRange(1, 1).setNote(
    'mostrar: grupo (botón principal) · sub (opción bajo su "padre") · viaje (un viaje, bajo Viajes) · oculta (no se ofrece).\n' +
    'reparto_categoria: excepciones al reparto por ingresos. Vacía la tabla para usar siempre el % de ingresos.');
  log.push('Creada: ' + TAB.CONFIG);
}

function crearFijos_(log) {
  const sh = nuevaTab_(ssCompartido_(), TAB.FIJOS, FIJOS_COLS, log);
  if (!sh) return;
  sh.getRange(2, 1, FIJOS_INICIALES.length, FIJOS_COLS.length).setValues(FIJOS_INICIALES);
  sh.getRange(2, 1, 50, 1).insertCheckboxes();
  sh.getRange(2, 3, 50, 1).setNumberFormat('#,##0.00 "€"');
  sh.getRange(1, 1).setNote('Marca "activo" cuando confirmes el importe. Añade fijos nuevos al FINAL (no insertes filas en medio: el id usa el número de fila).');
}

function crearGastosFran_(log) {
  const sh = nuevaTab_(ssFran_(), TAB.FRAN, DETALLE_HEADERS.concat([ID_APP_HEADER]), log);
  if (!sh) return;
  const n = sh.getMaxRows() - 1;
  sh.getRange(2, 4, n, 1).setNumberFormat('mmm-yy');
  sh.getRange(2, 5, n, 1).setNumberFormat('#,##0.00 "€"');
  sh.getRange(2, 8, n, 1).setNumberFormat('@');
}

/** Añade "id_app" en la primera columna libre a la derecha de cualquier dato existente. */
function asegurarColumnaIdApp_(sh, log) {
  const lastCol = sh.getLastColumn();
  const head = sh.getRange(1, 1, 1, Math.max(lastCol, 1)).getValues()[0].map(h => String(h).trim());
  if (head.indexOf(ID_APP_HEADER) >= 0) { log.push(sh.getName() + ': id_app ya existe'); return; }
  const lastRow = Math.max(sh.getLastRow(), 1);
  const v = sh.getRange(1, 1, lastRow, Math.max(lastCol, 1)).getValues();
  let usada = 0;
  v.forEach(f => f.forEach((c, i) => { if (c !== '' && c !== null && i + 1 > usada) usada = i + 1; }));
  const col = usada + 1;
  if (col > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
  sh.getRange(1, col).setValue(ID_APP_HEADER).setFontWeight('bold');
  sh.getRange(2, col, sh.getMaxRows() - 1, 1).setNumberFormat('@');
  log.push(sh.getName() + ': id_app añadida en la columna ' + columnaLetra_(col));
}

function columnaLetra_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function asegurarToken_(log) {
  const props = PropertiesService.getScriptProperties();
  let t = props.getProperty('APP_TOKEN');
  if (!t) {
    t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
    props.setProperty('APP_TOKEN', t);
    log.push('Token NUEVO generado. Cópialo en la app → Ajustes: ' + t);
  } else {
    log.push('Token ya existía (usa verToken() para verlo).');
  }
}

function instalarTrigger_(log) {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'generarFijosDiario')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('generarFijosDiario').timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  log.push('Trigger diario de fijos instalado (≈ 7:00).');
}

// ----------------------------- Tests.gs -----------------------------

/**
 * PRUEBAS. Ejecuta testTodo() desde el editor de Apps Script (después de setup()).
 * Crean movimientos con id "test-…", comprueban las tabs destino y lo limpian todo al final.
 * Cada movimiento de prueba lleva el detalle "PRUEBA APP – se borra sola".
 */

function testTodo() {
  const resultados = [];
  const correr = (nombre, fn) => {
    try { fn(); resultados.push('✅ ' + nombre); }
    catch (e) { resultados.push('❌ ' + nombre + ': ' + (e && e.message || e)); }
    finally { limpiarTests_(); }
  };
  correr('Reparto e ingresos', testReparto);
  correr('Crear / editar / borrar en cada tab destino', testCrudDestinos);
  correr('Idempotencia (mismo id dos veces)', testIdempotencia);
  correr('Cola offline simulada (lote con reintento)', testColaOffline);
  correr('Fijos automáticos sin duplicar', testFijos);
  console.log(resultados.join('\n'));
  if (resultados.some(r => r.indexOf('❌') === 0)) throw new Error('Hay pruebas fallidas:\n' + resultados.join('\n'));
  return resultados;
}

/* ------------------------------------------------------------------ */

const TEST_DETALLE = 'PRUEBA APP – se borra sola';

function mov_(extra) {
  return Object.assign({
    id: 'test-' + Utilities.getUuid(),
    cargado_por: 'Fran',
    tipo: 'Gasto',
    fecha: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'),
    importe_eur: 1.23,
    categoria_app: 'Supermercado',
    detalle: TEST_DETALLE,
    forma_pago: 'Revolut',
    personal_o_compartido: 'Compartido',
    pagado_por: 'Fran',
    editado_en: new Date().toISOString(),
  }, extra || {});
}

function assert_(cond, msg) { if (!cond) throw new Error(msg); }

function copias_(id) {
  const out = {};
  TABS_DESTINO.forEach(t => {
    const sh = hoja_(t);
    out[t] = buscarFilas_(sh, id, colIdApp_(sh));
  });
  return out;
}

function filaMov_(id) {
  const sh = hoja_(TAB.MOVIMIENTOS);
  const filas = buscarFilas_(sh, id, 1);
  return { n: filas.length, obj: filas.length ? filaAObjeto_(sh.getRange(filas[0], 1, 1, MOV_COLS.length).getValues()[0]) : null };
}

function despues_(ms) { return new Date(Date.now() + ms).toISOString(); }

/* ------------------------------------------------------------------ */

function testReparto() {
  const pct = leerPctIngresos_();
  assert_(Object.keys(pct).length > 0, 'No se leyeron % de la tab Ingresos');
  const r = repartoPara_('Supermercado', '2026-10-15');
  assert_(Math.abs(r.fran + r.cami - 1) < 0.02, 'El reparto no suma 100%: ' + JSON.stringify(r));
  const alq = repartoPara_('Alquiler', '2026-10-15');
  const exc = leerConfig_().reparto['Alquiler'];
  if (exc) assert_(alq.fran === exc.fran, 'La excepción de Alquiler no se aplica');
  // mes futuro sin datos → usa el último mes con datos
  const fut = repartoPara_('Supermercado', '2030-01-10');
  assert_(fut.fran + fut.cami > 0.98, 'El mes sin datos no cae al último mes con datos');
}

function testCrudDestinos() {
  const casos = [
    { m: mov_({ personal_o_compartido: 'Compartido' }), tab: TAB.AMBOS },
    { m: mov_({ personal_o_compartido: 'Personal', cargado_por: 'Cami', pagado_por: 'Cami' }), tab: TAB.CAMILA },
    { m: mov_({ personal_o_compartido: 'Personal', cargado_por: 'Fran', pagado_por: 'Fran' }), tab: TAB.FRAN },
  ];
  casos.forEach(c => {
    // Crear
    let res = sincronizar([c.m])[0];
    assert_(res.ok, 'Error creando: ' + res.error);
    let cp = copias_(c.m.id);
    assert_(cp[c.tab].length === 1, 'No se copió a ' + c.tab);
    const sh = hoja_(c.tab);
    const fila = sh.getRange(cp[c.tab][0], 1, 1, 7).getValues()[0];
    assert_(String(fila[2]).indexOf('[Revolut]') > 0, 'El detalle no incluye la forma de pago');
    assert_(Math.abs(num_(fila[4]) - 1.23) < 0.001, 'Importe mal copiado en ' + c.tab);

    // Editar importe
    res = sincronizar([Object.assign({}, c.m, { importe_eur: 4.56, editado_en: despues_(1000) })])[0];
    assert_(res.ok, 'Error editando: ' + res.error);
    cp = copias_(c.m.id);
    assert_(cp[c.tab].length === 1, 'La edición duplicó la fila en ' + c.tab);
    assert_(Math.abs(num_(sh.getRange(cp[c.tab][0], 5).getValue()) - 4.56) < 0.001, 'La edición no actualizó ' + c.tab);
    assert_(filaMov_(c.m.id).obj.importe_eur === 4.56, 'La edición no actualizó Movimientos');

    // Borrar
    res = sincronizar([Object.assign({}, c.m, { estado: 'borrado', editado_en: despues_(2000) })])[0];
    assert_(res.ok, 'Error borrando: ' + res.error);
    cp = copias_(c.m.id);
    assert_(TABS_DESTINO.every(t => cp[t].length === 0), 'La fila no se eliminó de ' + c.tab);
    assert_(filaMov_(c.m.id).obj.estado === 'borrado', 'Movimientos no quedó en estado borrado');
  });

  // Cambiar de destino: compartido → personal de Cami
  const m = mov_();
  sincronizar([m]);
  sincronizar([Object.assign({}, m, { personal_o_compartido: 'Personal', pagado_por: 'Cami', editado_en: despues_(1000) })]);
  const cp = copias_(m.id);
  assert_(cp[TAB.AMBOS].length === 0 && cp[TAB.CAMILA].length === 1, 'Mover de Ambos a Camila no funcionó');

  // Ingreso: solo en Movimientos
  const ing = mov_({ tipo: 'Ingreso', tipo_ingreso: 'Extra-freelance', categoria_app: '', pagado_por: 'Cami' });
  const r = sincronizar([ing])[0];
  assert_(r.ok && r.destino === '', 'El ingreso no debería copiarse a ninguna tab');
  assert_(filaMov_(ing.id).obj.tipo === 'Ingreso', 'El ingreso no quedó en Movimientos');
}

function testIdempotencia() {
  const m = mov_();
  sincronizar([m]);
  sincronizar([m]);
  sincronizar([m, m]);
  assert_(filaMov_(m.id).n === 1, 'Movimientos tiene el id repetido');
  assert_(copias_(m.id)[TAB.AMBOS].length === 1, 'Detalle Ambos tiene el id repetido');
  // Una versión vieja no pisa una nueva
  sincronizar([Object.assign({}, m, { importe_eur: 9.99, editado_en: despues_(5000) })]);
  sincronizar([Object.assign({}, m, { importe_eur: 1.11, editado_en: despues_(-60000) })]);
  assert_(filaMov_(m.id).obj.importe_eur === 9.99, 'Una edición antigua pisó a una nueva');
}

/**
 * Simula el móvil sin conexión: varios movimientos quedan en cola (alta + edición
 * del mismo id + otro alta + un borrado) y se mandan juntos; luego la respuesta "se
 * pierde" y el móvil reintenta el mismo lote completo.
 */
function testColaOffline() {
  const a = mov_({ importe_eur: 10 });
  const aEditado = Object.assign({}, a, { importe_eur: 12.5, editado_en: despues_(1000) });
  const b = mov_({ personal_o_compartido: 'Personal', categoria_app: 'Delivery' });
  const c = mov_();
  const cBorrado = Object.assign({}, c, { estado: 'borrado', editado_en: despues_(1000) });
  const cola = [a, aEditado, b, c, cBorrado];

  const r1 = sincronizar(cola);
  assert_(r1.every(r => r.ok), 'Algún elemento de la cola falló: ' + JSON.stringify(r1));
  const r2 = sincronizar(cola); // reintento
  assert_(r2.every(r => r.ok), 'El reintento falló: ' + JSON.stringify(r2));

  assert_(filaMov_(a.id).n === 1 && filaMov_(a.id).obj.importe_eur === 12.5, 'La edición en cola no quedó aplicada una sola vez');
  assert_(copias_(a.id)[TAB.AMBOS].length === 1, 'La copia de A está duplicada o falta');
  assert_(copias_(b.id)[TAB.FRAN].length === 1, 'B (personal de Fran) no está en Gastos Fran');
  assert_(filaMov_(c.id).obj.estado === 'borrado', 'C no quedó borrado');
  assert_(TABS_DESTINO.every(t => copias_(c.id)[t].length === 0), 'C sigue en una tab destino');
}

function testFijos() {
  const sh = hoja_(TAB.FIJOS);
  const fila = sh.getLastRow() + 1;
  sh.getRange(fila, 1, 1, FIJOS_COLS.length)
    .setValues([[true, TEST_DETALLE, 3.21, 'Suscripciones', 'Compartido', 'Fran', 'Revolut', 1]]);
  try {
    const hoy = new Date();
    generarFijos_(hoy);
    generarFijos_(hoy); // segunda vez el mismo día → no duplica
    const id = 'fijo-' + fila + '-' + Utilities.formatDate(hoy, TZ, 'yyyy-MM');
    assert_(filaMov_(id).n === 1, 'El fijo no se creó o se duplicó');
    assert_(filaMov_(id).obj.cargado_por === 'Auto', 'El fijo no tiene cargado_por = Auto');
    assert_(copias_(id)[TAB.AMBOS].length === 1, 'El fijo no se copió a Detalle Ambos');
    sincronizar([Object.assign(filaMov_(id).obj, { estado: 'borrado', editado_en: despues_(1000) })]);
  } finally {
    sh.deleteRow(fila);
  }
}

/** Elimina físicamente todo rastro de pruebas (Movimientos + tabs destino). */
function limpiarTests_() {
  _cache.idCols = {};
  const borrarPor = (sh, col, pred) => {
    const last = sh.getLastRow();
    if (last < 2) return;
    const v = sh.getRange(2, col, last - 1, 1).getValues();
    for (let i = v.length - 1; i >= 0; i--) if (pred(String(v[i][0]), i + 2)) sh.deleteRow(i + 2);
  };
  TABS_DESTINO.forEach(t => {
    const sh = hoja_(t);
    borrarPor(sh, colIdApp_(sh), id => id.indexOf('test-') === 0);
    borrarPor(sh, 3, d => d.indexOf(TEST_DETALLE) === 0);
  });
  const mov = hoja_(TAB.MOVIMIENTOS);
  const det = MOV_COLS.indexOf('detalle') + 1;
  const last = mov.getLastRow();
  if (last >= 2) {
    const v = mov.getRange(2, 1, last - 1, det).getValues();
    for (let i = v.length - 1; i >= 0; i--) {
      if (String(v[i][0]).indexOf('test-') === 0 || String(v[i][det - 1]) === TEST_DETALLE) mov.deleteRow(i + 2);
    }
  }
  SpreadsheetApp.flush();
}
