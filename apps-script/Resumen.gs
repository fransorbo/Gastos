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
    sh.getRange(2, 1, last - 1, Math.max(7, idCol)).getValues().forEach(f => {
      if (!String(f[0]).trim() && !String(f[1]).trim()) return;
      let y = Number(f[5]), m = Number(f[6]);
      if ((!y || !m) && f[3] instanceof Date) { y = f[3].getFullYear(); m = f[3].getMonth() + 1; }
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

/** Viaje de una fila de Viajes según el inicio del Detalle ("TFE 26 · …"); '' si no tiene. */
function viajeDeFila_(detalle, lista) {
  const d = norm_(detalle);
  for (let i = 0; i < lista.length; i++) {
    const v = norm_(lista[i]);
    if (d === v || d.indexOf(v + ' ') === 0 || d.indexOf(v + '·') === 0 || d.indexOf(v + '-') === 0) return lista[i];
  }
  return '';
}

/** Suma por viaje: [{ nombre, gastado }] (los sin viaje van como "Sin viaje"). */
function porViaje_(filas, lista) {
  const acc = {};
  filas.forEach(f => {
    const v = viajeDeFila_(f.detalle, lista) || 'Sin viaje';
    acc[v] = (acc[v] || 0) + f.importe;
  });
  return Object.keys(acc).map(nombre => ({ nombre, gastado: r2_(acc[nombre]) }))
    .sort((a, b) => (a.nombre === 'Sin viaje') - (b.nombre === 'Sin viaje') || b.gastado - a.gastado);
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
      if (esViajes_(k) && a.length) fila.viajes = porViaje_(a, viajes);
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
      if (esViajes_(k) && a.length) fila.viajes = porViaje_(a, viajes);
      return fila;
    });
    filas.sort((a, b) => b.gastado - a.gastado || b.ppto - a.ppto || b.anterior - a.anterior);
    return filas;
  };

  const compartido = armar(TAB.AMBOS, 'compartido');
  const personal = armar(usuario === 'Cami' ? TAB.CAMILA : TAB.FRAN, 'personal');
  const tot = (arr, campo) => r2_(arr.reduce((s, f) => s + f[campo], 0));

  return {
    anio, usuario, hasta,
    compartido, personal,
    totales: {
      compartido: tot(compartido, 'gastado'), compartidoPpto: tot(compartido, 'ppto'), compartidoAnterior: tot(compartido, 'anterior'),
      personal: tot(personal, 'gastado'), personalPpto: tot(personal, 'ppto'), personalAnterior: tot(personal, 'anterior'),
    },
  };
}
