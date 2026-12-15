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
