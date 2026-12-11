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
