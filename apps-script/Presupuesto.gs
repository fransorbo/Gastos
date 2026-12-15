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
