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

/** Completa la fila del mes de `hoy` en Ahorros ESP (desde el día 2). */
function completarFilaAhorros_(hoy) {
  if (hoy.getDate() < 2) return { omitido: 'todavía no es día 2' };
  const anio = hoy.getFullYear(), mes = hoy.getMonth() + 1;
  const sh = hoja_(TAB.AHORROS);
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  const datos = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const tipos = datos[AHORROS_FILA_TIPOS - 1].map(tipoColAhorros_);
  const headers = datos[AHORROS_FILA_HEADERS - 1];
  const cols = t => tipos.map((x, j) => x === t ? j : -1).filter(j => j >= 0);
  const manual = cols('manual'), auto = cols('auto'), calc = cols('calcular');
  if (!calc.length && !auto.length) return { omitido: 'la fila 1 no indica Manual/Auto/Calcular' };

  // Fila del mes (o una nueva debajo del último mes).
  let fila = -1, ultimaFecha = -1;
  for (let i = AHORROS_FILA_HEADERS; i < datos.length; i++) {
    if (datos[i][0] instanceof Date) ultimaFecha = i;
    if (mismoMes_(datos[i][0], anio, mes)) { fila = i; break; }
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('No se pudo tomar el lock');
  try {
    if (fila < 0) {
      if (ultimaFecha < 0) return { omitido: 'no encontré meses en la columna A' };
      fila = ultimaFecha + 1;
      if (fila + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
      sh.getRange(fila, 1, 1, lastCol).copyTo(sh.getRange(fila + 1, 1, 1, lastCol), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sh.getRange(fila + 1, 1).setValue(new Date(anio, mes - 1, 1));
      while (datos.length <= fila) datos.push(new Array(lastCol).fill(''));
      datos[fila] = new Array(lastCol).fill(''); datos[fila][0] = new Date(anio, mes - 1, 1);
    }
    const n = fila + 1; // número de fila en el sheet

    if (calc.length && calc.every(j => !vacio_(datos[fila][j]))) return { omitido: 'la fila ya estaba completa', fila: n };

    // Última fila completa: la más cercana arriba con algún valor Manual cargado.
    let modelo = -1;
    for (let i = fila - 1; i >= AHORROS_FILA_HEADERS; i--) {
      if (manual.some(j => !vacio_(datos[i][j]))) { modelo = i; break; }
    }
    const escrito = [];
    if (modelo >= 0 && auto.length) {
      const formulas = sh.getRange(modelo + 1, 1, 1, lastCol).getFormulasR1C1()[0];
      auto.forEach(j => {
        if (formulas[j]) { sh.getRange(n, j + 1).setFormulaR1C1(formulas[j]); escrito.push(String(headers[j]).trim() + ' (fórmula)'); }
      });
    }

    const pc = paramsCripto_();
    const dia1 = new Date(anio, mes - 1, 1);
    const faltan = [];
    calc.forEach(j => {
      if (!vacio_(datos[fila][j])) return;
      const sym = simboloCripto_(headers[j]);
      const cant = sym ? pc[sym] : null;
      if (!sym || !cant) { faltan.push(String(headers[j]).trim() + ' (sin cantidad configurada)'); return; }
      const usd = precioCriptoUSD_(sym, dia1);
      if (!usd) { faltan.push(String(headers[j]).trim() + ' (sin precio)'); return; }
      const eur = Math.round(usd * cant * pc.usdEur * 100) / 100;
      sh.getRange(n, j + 1).setValue(eur);
      escrito.push(String(headers[j]).trim() + ' = ' + eur + ' (precio ' + Math.round(usd) + ' USD)');
    });
    return { fila: n, mes: anio + '-' + String(mes).padStart(2, '0'), modelo: modelo + 1, escrito, faltan };
  } finally {
    lock.releaseLock();
  }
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
