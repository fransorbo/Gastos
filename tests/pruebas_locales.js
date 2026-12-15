// Datos de prueba que imitan la estructura real de los sheets.
const hoy = new Date();
const Y = hoy.getFullYear(), M = hoy.getMonth() + 1;
const d = (y, m, dd) => new Date(y, m - 1, dd, 12);
const H = ['Categoria Principal', 'Subcategoría', 'Detalle', 'Periodo', ' Valor', 'AÑO', 'MES'];

const ambosRows = [H,
  ['Alimentación', 'Supermercado', 'Mercadona', d(Y, M, 2), 50, Y, M],
  ['Vivienda_y_Servicios', 'Alquiler', 'Mes', d(Y, M, 1), 1055, Y, M],
  ['Transporte', 'Uber,etc', 'Bolt', d(Y, M, 3), 7.5, Y, M],
  ['Alimentación', 'Supermercado', 'Carrefour', d(Y, M - 1 || 12, 10), 20, M - 1 ? Y : Y - 1, M - 1 || 12],
];
const camiRows = [['Categoria Principal', 'Subcategoría', 'detalle', 'fecha', ' valor', 'AÑO', 'MES'],
  ['Alimentación', 'Supermercado', 'Agua', d(Y, M, 4), 0.75, Y, M],
];
const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre ', 'Noviembre ', 'Diciembre'];
const fila = (lab, arr) => [lab].concat(arr);
const ingresos = [
  fila(' ', ['2025'].concat(Array(11).fill('')).concat(['2026']).concat(Array(11).fill(''))),
  fila('INGRESOS', Array(24).fill('')),
  fila('Columna 1', meses.concat(meses)),
  fila('CAMI', Array(24).fill(1944)),
  fila('FRAN', Array(24).fill(2900)),
  fila('TOTAL ', Array(24).fill(4844)),
  [],
  fila('', ['PORCENTAJE DE INGRESO DEL TOTAL'].concat(Array(23).fill(''))),
  fila('', meses.concat(meses)),
  fila('CAMI', Array(12).fill(0.5).concat(Array(10).fill(0.4)).concat([0, 0])),
  fila('FRAN', Array(12).fill(0.5).concat(Array(10).fill(0.6)).concat([1, 0])), // nov-26: solo un sueldo cargado
];
const ppto = [['Categoria Principal', 'Subcategoría', 'TIPO', 'PPTO compartido', 'PPTO personal'],
  ['Vivienda_y_Servicios', 'Alquiler', 'Fijo', 1055, ''],
  ['Alimentación', 'Supermercado', 'Variable', 300, 20],
  ['Transporte', 'Uber,etc', 'Variable', 25, 25],
  ['Cuidado_Personal_y_Bienestar', 'Ropa y calzado', 'Variable', '', 100],
];

FAKE[SHEET_COMPARTIDO_ID] = new FakeSS(SHEET_COMPARTIDO_ID, [
  { name: 'Ingresos', rows: ingresos, maxCols: 37 },
  { name: 'Detalle Ambos', rows: ambosRows, maxRows: 8, maxCols: 28 },
  { name: 'Detalle Camila', rows: camiRows, maxRows: 1005, maxCols: 24 },
  { name: 'PPTO', rows: ppto },
]);
// Ambos usa fórmulas en AÑO/MES
const amb = FAKE[SHEET_COMPARTIDO_ID].getSheetByName('Detalle Ambos');
for (let r = 2; r <= 5; r++) { amb.formulas[r + ',6'] = '=YEAR(R[0]C[-2])'; amb.formulas[r + ',7'] = '=MONTH(R[0]C[-3])'; }
FAKE[SHEET_FRAN_ID] = new FakeSS(SHEET_FRAN_ID, [{ name: 'Ahorros ESP', rows: [['x']] }]);

function check(c, m) { if (!c) throw new Error('CHECK: ' + m); print('  ok - ' + m); }

print('== setup()');
setup().forEach(l => print('  ' + l));
print('== setup() otra vez (idempotente)');
setup().forEach(l => print('  ' + l));
const ss = FAKE[SHEET_COMPARTIDO_ID];
check(ss.getSheetByName('Detalle Ambos').getRange(1, 8).getValue() === 'id_app', 'id_app en H de Detalle Ambos');
check(ss.getSheetByName('Detalle Camila').getRange(1, 8).getValue() === 'id_app', 'id_app en H de Detalle Camila');
check(ss.sheets.filter(s => /respaldo/.test(s.name)).length === 2, '2 respaldos (no duplicados)');
check(FAKE[SHEET_FRAN_ID].getSheetByName('Gastos Fran').getRange(1, 8).getValue() === 'id_app', 'Gastos Fran creada con id_app');
const token = _props.APP_TOKEN;
check(!!token, 'token generado');

const parcial = repartoPara_('Supermercado', '2026-11-10');
check(parcial.fran === 0.6 && parcial.cami === 0.4, 'mes con un solo sueldo cargado (100/0) se ignora → usa octubre 60/40');
print('== testTodo()');
_cache.config = null; _cache.pct = null;
testTodo().forEach(l => print('  ' + l));
check(ss.getSheetByName('Detalle Ambos').getLastRow() === 5, 'Detalle Ambos limpio tras tests (5 filas)');
check(ss.getSheetByName('Movimientos').getLastRow() === 1, 'Movimientos limpio tras tests');
check(FAKE[SHEET_FRAN_ID].getSheetByName('Gastos Fran').getLastRow() === 1, 'Gastos Fran limpio tras tests');

print('== doPost');
const post = body => JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } }).s);
check(post({ token: 'malo', action: 'bootstrap' }).ok === false, 'token incorrecto rechazado');
const boot = post({ token, action: 'bootstrap' });
check(boot.ok && boot.data.categorias.length === 40, 'bootstrap devuelve 8 grupos + 24 subcategorías + 8 viajes');
check(boot.data.categorias.filter(c => c.mostrar === 'grupo').map(c => c.categoria_app).join(',') === 'Vivienda,Alimentación,Transporte,Cuidado personal,Educación,Ocio,Viajes,Otros', 'los 8 grupos en orden');
check(boot.data.categorias.filter(c => c.padre === 'Otros').map(c => c.categoria_app).join(',') === 'Regalos,Eventos especiales,Otros,Imprevistos', 'Otros tiene Regalos, Eventos, Otros e Imprevistos');
check(boot.data.categorias.filter(c => c.mostrar === 'viaje').length === 8, '8 viajes de 2026 bajo Viajes');
check(JSON.stringify(boot.data.formasPagoPorPersona.Fran) === '["Santander","Revolut","Cash","Sabadell","Monedas"]', 'formas de pago de Fran en su orden');
check(JSON.stringify(boot.data.formasPagoPorPersona.Cami) === '["Santander","Sabadell","Cash","Revolut"]', 'formas de pago de Cami en su orden, sin Monedas');
// Formato viejo de Config (una sola columna "orden"): ambos ven la misma lista
{
  const cfgSh = ss.getSheetByName('Config');
  cfgSh._set(1, 11, 'orden'); cfgSh._set(1, 12, '');
  _cache.config = null;
  const viejo = leerConfig_();
  check(viejo.formasPagoPorPersona.Cami.length === 5 && viejo.formasPagoPorPersona.Fran[0] === 'Santander', 'Config con formato viejo sigue funcionando');
  cfgSh._set(1, 11, 'orden_fran'); cfgSh._set(1, 12, 'orden_cami');
  _cache.config = null;
}
const key = Y + '-' + String(M).padStart(2, '0');
print('  pctIngresos keys: ' + Object.keys(boot.data.pctIngresos).join(','));

// Llenar Detalle Ambos (maxRows 8) para forzar inserción de filas, y probar fórmulas
const items = [];
for (let i = 0; i < 6; i++) items.push({ id: 'u-' + i, cargado_por: 'Cami', tipo: 'Gasto', fecha: key + '-05', importe_eur: '10,5', categoria_app: i % 2 ? 'Uber/taxi' : 'Supermercado', detalle: 'Test ' + i, forma_pago: 'Cash', personal_o_compartido: 'Compartido', pagado_por: 'Cami', editado_en: '2026-01-01T00:00:0' + i + 'Z' });
const r = post({ token, action: 'sync', items });
check(r.ok && r.data.every(x => x.ok), 'sync de 6 compartidos ok: ' + JSON.stringify(r.data.map(x => x.destino)));
const ambos = ss.getSheetByName('Detalle Ambos');
check(ambos.getLastRow() === 11, 'Detalle Ambos tiene 11 filas con datos');
check(ambos.getMaxRows() > 200, 'se insertaron filas dentro del rango (antes de la primera libre)');
check(ambos.getRange(6, 4).getValue() === key + '-01', 'Periodo (D) = día 1 del mes, no la fecha exacta');
check(ambos.getRange(6, 7).getValue() === M, 'MES calculado por la fórmula copiada');
check(ambos.getRange(6, 3).getValue() === 'Test 0 [Cash]', 'detalle con [forma]');
check(ambos.getRange(6, 5).getValue() === 10.5, 'importe "10,5" → 10.5');
check(ambos.formulas['6,6'] === '=YEAR(R[0]C[-2])', 'AÑO copia la fórmula de la fila de arriba');
const mov = ss.getSheetByName('Movimientos');
const m0 = filaAObjeto_(mov.getRange(2, 1, 1, MOV_COLS.length).getValues()[0]);
check(m0.pct_fran === 0.6 && m0.pct_cami === 0.4, 'reparto por ingresos aplicado (' + m0.pct_fran + '/' + m0.pct_cami + ')');
const alq = post({ token, action: 'sync', items: [{ id: 'alq', cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-01', importe_eur: 1055, categoria_app: 'Alquiler', personal_o_compartido: 'Compartido', pagado_por: 'Fran' }] });
const ma = filaAObjeto_(mov.getRange(8, 1, 1, MOV_COLS.length).getValues()[0]);
check(ma.pct_fran === 1 && ma.pct_cami === 0 && ma.fijo_o_variable === 'Fijo', 'Alquiler 100% Fran y Fijo');
const manual = post({ token, action: 'sync', items: [{ id: 'man', cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-01', importe_eur: 20, categoria_app: 'Salidas', personal_o_compartido: 'Compartido', pagado_por: 'Fran', pct_fran: 0.5, pct_cami: 0.5 }] });
check(filaAObjeto_(mov.getRange(9, 1, 1, MOV_COLS.length).getValues()[0]).pct_fran === 0.5, 'reparto manual 50/50 respetado');
const malo = post({ token, action: 'sync', items: [{ id: 'bad', cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-01', importe_eur: 5, categoria_app: 'Inventada' }] });
check(malo.ok && malo.data[0].ok === false, 'categoría desconocida → error por item, no rompe el lote');
check(filaAObjeto_(mov.getRange(9, 1, 1, MOV_COLS.length).getValues()[0]).categoria_app === 'Food & Drinks', 'alias viejo "Salidas" se guarda como "Food & Drinks"');
{
  const g = post({ token, action: 'sync', items: [{ id: 'grp', cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-01', importe_eur: 5, categoria_app: 'Vivienda', personal_o_compartido: 'Personal' }] });
  check(g.data[0].ok === false, 'un grupo (Vivienda) no se puede guardar sin subcategoría');
  const ed = post({ token, action: 'sync', items: [{ id: 'edu', cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-01', importe_eur: 5, categoria_app: 'Educación', personal_o_compartido: 'Personal', estado: 'activo' }] });
  check(ed.data[0].ok, 'subcategoría Educación (mismo nombre que su grupo) se acepta');
  const sv = post({ token, action: 'sync', items: [{ id: 'srv', cargado_por: 'Cami', tipo: 'Gasto', fecha: key + '-01', importe_eur: 60, categoria_app: 'Servicios', personal_o_compartido: 'Compartido', pagado_por: 'Fran' }] });
  const filaSrv = filaAObjeto_(mov.getRange(mov.getLastRow(), 1, 1, MOV_COLS.length).getValues()[0]);
  check(sv.data[0].ok && filaSrv.pct_fran === 1, 'Servicios sigue al 100% Fran');
  post({ token, action: 'sync', items: [{ id: 'edu', estado: 'borrado', editado_en: '2099-01-01T00:00:00Z' }, { id: 'srv', estado: 'borrado', editado_en: '2099-01-01T00:00:00Z' }] });
}

const cu = post({ token, action: 'sync', items: [1, 2, 3].map(i => ({ id: 'cuo-c' + i, cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-0' + i, importe_eur: 100, categoria_app: 'Hogar', detalle: 'Mesa (cuota ' + i + '/3)', personal_o_compartido: 'Personal', pagado_por: 'Fran', fijo_o_variable: 'Cuotas' })) });
check(cu.data.every(x => x.ok && x.destino.indexOf('Gastos Fran!') === 0), 'cuotas se copian a Gastos Fran');
{
  const ult = filaAObjeto_(mov.getRange(mov.getLastRow(), 1, 1, MOV_COLS.length).getValues()[0]);
  check(ult.fijo_o_variable === 'Cuotas', 'fijo_o_variable = Cuotas se respeta');
}
const lst = post({ token, action: 'list', limite: 50 });
check(lst.ok && lst.data.length === 11, 'list devuelve 11 movimientos');
const res = post({ token, action: 'resumen', mes: key, usuario: 'Cami' });
check(res.ok, 'resumen ok');
const sup = res.data.compartido.find(x => x.nombre === 'Supermercado');
print('  compartido: ' + JSON.stringify(res.data.compartido.map(x => [x.nombre, x.gastado, x.ppto])));
print('  personal: ' + JSON.stringify(res.data.personal.map(x => [x.nombre, x.gastado, x.ppto])));
print('  totales: ' + JSON.stringify(res.data.totales));
check(sup.gastado === 50 + 31.5 && sup.ppto === 300, 'resumen suma Supermercado del mes (incluye filas manuales) vs PPTO');
check(sup.movimientos.length === 4, 'Supermercado trae sus 4 movimientos (1 manual + 3 de la app)');
check(sup.movimientos.filter(x => x.fecha === key + '-05' && x.cargado_por === 'Cami' && x.id).length === 3, 'los de la app traen fecha exacta, quién cargó e id');
check(sup.movimientos.some(x => !x.fecha && !x.id && x.detalle === 'Mercadona' && x.importe === 50), 'la fila manual aparece sin fecha (a mano)');
check(Math.round(sup.movimientos.reduce((s, x) => s + x.importe, 0) * 100) / 100 === sup.gastado, 'los movimientos suman lo gastado');
const fj = post({ token, action: 'fijos' });
check(fj.ok && fj.data.length === 5 && fj.data.every(x => !x.activo), '5 fijos precargados desactivados');
const tg = post({ token, action: 'fijoToggle', fila: 2, activo: true });
check(tg.data[0].activo === true, 'activar fijo');
generarFijos_(new Date(Y, M - 1, 28));
generarFijos_(new Date(Y, M - 1, 28));
check(mov.getRange(2, 1, mov.getLastRow() - 1, 1).getValues().filter(x => x[0] === 'fijo-2-' + key).length === 1, 'fijo de alquiler creado una sola vez');

print('== Viajes, Mes vs anterior y Año');
const vj = post({ token, action: 'sync', items: [{ id: 'vj1', cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-07', importe_eur: 26.64, categoria_app: 'TFE 26', detalle: 'cabify ida', forma_pago: 'Santander', personal_o_compartido: 'Compartido', pagado_por: 'Fran' },
  { id: 'vj2', cargado_por: 'Fran', tipo: 'Gasto', fecha: key + '-08', importe_eur: 10, categoria_app: 'Viajes', detalle: 'algo viejo', personal_o_compartido: 'Compartido', pagado_por: 'Fran' }] });
check(vj.data.every(x => x.ok && x.destino.indexOf('Detalle Ambos!') === 0), 'gastos de viaje van a Detalle Ambos');
{
  const amb2 = ss.getSheetByName('Detalle Ambos');
  const f = amb2.getRange(1, 1, amb2.getLastRow(), 3).getValues().find(r => /cabify ida/.test(r[2]));
  check(f[1] === 'Viajes' && f[2] === 'TFE 26 · cabify ida [Santander]', 'viaje: Subcategoría "Viajes" y Detalle "TFE 26 · cabify ida [Santander]"');
}
_cache.det = null; _cache.movs = null;
const rm = post({ token, action: 'resumen', mes: key, usuario: 'Fran' });
const supM = rm.data.compartido.find(x => x.nombre === 'Supermercado');
check(supM.anterior === 20, 'Mes: Supermercado trae lo del mes anterior (20 €)');
const viaM = rm.data.compartido.find(x => x.nombre === 'Viajes');
print('  viajes: ' + JSON.stringify(viaM.viajes));
check(viaM && viaM.gastado === 36.64 && viaM.viajes[0].nombre === 'TFE 26' && viaM.viajes[0].gastado === 26.64 && viaM.viajes[1].nombre === 'Sin viaje', 'Mes: Viajes desglosado por viaje');
check(rm.data.totales.compartidoAnterior >= 20, 'Mes: total del mes anterior');
const ra = post({ token, action: 'resumenAnio', anio: Y, usuario: 'Fran' });
check(ra.ok && ra.data.hasta === M, 'Año: compara hasta el mes actual');
const supA = ra.data.compartido.find(x => x.nombre === 'Supermercado');
print('  año supermercado: ' + JSON.stringify([supA.gastado, supA.anterior, supA.ppto]));
check(supA.ppto === 3600 && supA.pptoMensual === 300, 'Año: presupuesto anual = mensual × 12');
check(Math.round(supA.meses.reduce((a, b) => a + b, 0) * 100) / 100 === supA.gastado, 'Año: los meses suman el total');
check(ra.data.compartido.find(x => x.nombre === 'Viajes').viajes.some(v => v.nombre === 'TFE 26'), 'Año: Viajes por viaje');
const ra0 = post({ token, action: 'resumenAnio', anio: Y - 1, usuario: 'Fran' });
check(ra0.ok && ra0.data.hasta === 12, 'Año pasado: año completo');
const nv = post({ token, action: 'nuevoViaje', nombre: ' par 27 ' });
check(nv.ok && nv.data.categorias.some(c => c.categoria_app === 'PAR 27' && c.mostrar === 'viaje' && c.padre === 'Viajes'), 'nuevoViaje agrega "PAR 27" en Config');
check(post({ token, action: 'nuevoViaje', nombre: 'PAR 27' }).ok === false, 'nuevoViaje rechaza duplicados');
check(post({ token, action: 'sync', items: [{ id: 'vj3', cargado_por: 'Cami', tipo: 'Gasto', fecha: key + '-09', importe_eur: 5, categoria_app: 'PAR 27', personal_o_compartido: 'Personal', pagado_por: 'Cami' }] }).data[0].ok, 'se puede cargar en el viaje nuevo');
{
  // Tab CATEG VIAJES: copia de una fila vieja de Viajes con su lugar y mes del viaje
  const amb3 = ss.getSheetByName('Detalle Ambos');
  const fv = amb3.getRange(1, 1, amb3.getLastRow(), 7).getValues().find(r => /algo viejo/.test(r[2]));
  const cvSh = ss.insertSheet('CATEG VIAJES');
  const mesesTxt = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  cvSh.getRange(1, 1, 4, 10).setValues([
    ['Categoria Principal', 'Subcategoría', 'Detalle', 'Periodo', 'Valor', 'AÑO', 'MES', 'LUGAR', 'MES AÑO', 'TIPO'],
    [fv[0], fv[1], fv[2], fv[3], '10,00€', String(Y), String(M), 'Tenerife', 'nov-' + String(Y).slice(-2), 'GASTOS AMBOS'],
    ['Viajes_Eventos_Otros', 'Viajes', 'tren viejo', 'x', '$ 99,00', String(Y), String(M), 'Segovia', 'dic-24', 'Gastos cami'],
    ['Viajes_Eventos_Otros', 'Viajes', 'otro', 'x', '1', String(Y), String(M), '', '', 'GASTOS AMBOS'],
  ]);
  _cache.det = null; _cache.cv = null;
  check(mesAnio_('sept-26').m === 9 && mesAnio_('dic-24').y === 2024 && mesAnio_('Ene-2025').m === 1, 'MES AÑO: entiende "sept-26", "dic-24", "Ene-2025"');
  const rmv = post({ token, action: 'resumen', mes: key, usuario: 'Fran' });
  const vm = rmv.data.compartido.find(x => x.nombre === 'Viajes').viajes;
  print('  viajes con CATEG: ' + JSON.stringify(vm));
  const esperado = Y === 2026 ? 'TFE 26' : 'Tenerife ' + String(Y).slice(-2);
  check(vm.length === 1 && vm[0].nombre === esperado && vm[0].gastado === 36.64, 'la fila vieja toma el viaje de CATEG VIAJES (alias a ' + esperado + ')');
  const rav = post({ token, action: 'resumenAnio', anio: Y, usuario: 'Fran' }).data.viajes;
  print('  viajes del año: ' + JSON.stringify(rav.map(v => [v.nombre, v.m, v.total, v.lineas.length])));
  check(rav.length === 1 && rav[0].nombre === esperado && rav[0].total === 36.64 && rav[0].compartido === 36.64 && rav[0].lineas.length === 2, 'Año: lista de viajes con costo total y líneas');
  ss.sheets.splice(ss.sheets.indexOf(cvSh), 1);
  _cache.cv = null;
}
{
  // Fila vieja sin AÑO/MES: el mes sale del Periodo en texto ("mar-25")
  const ambX = ss.getSheetByName('Detalle Ambos');
  const fx = ambX.getLastRow() + 1;
  ambX.getRange(fx, 1, 1, 7).setValues([['Vivienda_y_Servicios', 'Hogar compras y mantenimiento', 'IKEA viejo', 'mar-25', '54,89', '', '']]);
  _cache.det = null;
  check(leerDetalle_(TAB.AMBOS).some(f => f.detalle === 'IKEA viejo' && f.y === 2025 && f.m === 3), 'fila sin AÑO/MES toma el mes del Periodo ("mar-25")');
  ambX.deleteRow(fx); _cache.det = null;
  // Presupuesto: cascada de una persona
  check(valorDesde_('2027-02:33%', '2027-01') === 0 && valorDesde_('2027-02:33%', '2027-03') === 0.33, 'ahorro_meta rige desde su mes');
  check(valorDesde_('2027-01:1040; 2027-02:2500', '2027-01') === 1040 && valorDesde_('2027-01:1040; 2027-02:2500', '2027-05') === 2500, 'ingreso esperado por tramos');
  check(grupoPresupuesto_('Alquiler') === 'fijo' && grupoPresupuesto_('Viajes') === 'gusto' && grupoPresupuesto_('Uber,etc') === 'variable', 'grupos fijo/gusto/variable');
  _cache.config = null; leerConfig_();
  Object.assign(_cache.config.parametros, { ahorro_meta: '2000-01:33%', ingreso_esperado_Fran: '2000-01:2500', aporte_cuenta_comun: 1800 });
  const pr = post({ token, action: 'presupuesto', mes: key, usuario: 'Fran' });
  check(pr.ok, 'acción presupuesto responde');
  const d = pr.data, ps = d.pasos;
  print('  presupuesto: ' + JSON.stringify(ps.map(p => [p.clave, p.importe])) + ' disponible ' + d.disponible);
  check(ps[0].importe === Math.max(2500, d.ingresos.cobrado) && (d.ingresos.aCobrar > 0) === (d.ingresos.cobrado < 2495), 'ingresos = cobrado + a cobrar hasta el esperado');
  const alq = ps.find(p => p.clave === 'fijos').lineas.find(l => l.nombre === 'Alquiler');
  check(alq && alq.compartido > 0 && alq.compartido % 1055 === 0, 'Alquiler: Fran paga el 100% (reparto de Config)');
  check(ps.length === 7 && Math.abs(ps[5].importe + ps[6].importe - r2_(0.33 * ps[0].importe)) < 0.02, 'ahorro compartido + personal = 33% de los ingresos');
  const resto = ps.slice(1).reduce((s, p) => s + p.importe, 0);
  check(Math.abs(d.disponible - (ps[0].importe - resto)) < 0.02, 'disponible = ingresos − todo lo demás');
  const pc = post({ token, action: 'presupuesto', mes: key, usuario: 'Cami' }).data;
  const alqC = pc.pasos.find(p => p.clave === 'fijos').lineas.find(l => l.nombre === 'Alquiler');
  check(alqC && alqC.importe === 0 && alqC.movs.length > 0 && alqC.movs.every(m => m.parte === 0 && m.total === 1055), 'Cami ve el alquiler con su parte en 0 € (es 100% de Fran)');
  // Ningún gasto compartido se pierde: las partes de los dos suman el total de Detalle Ambos del mes
  const totAmbos = r2_(leerDetalle_(TAB.AMBOS).filter(f => f.y === Y && f.m === M).reduce((s, f) => s + f.importe, 0));
  const partes = dd => dd.pasos.slice(1, 5).reduce((s, p) => s + p.lineas.reduce((t, l) => t + l.compartido, 0), 0);
  const nMovs = dd => dd.pasos.slice(1, 5).reduce((s, p) => s + p.lineas.reduce((t, l) => t + l.movs.filter(m => m.de === 'compartido').length, 0), 0);
  const nAmbos = leerDetalle_(TAB.AMBOS).filter(f => f.y === Y && f.m === M).length;
  check(Math.abs(partes(d) + partes(pc) - totAmbos) < 0.05, 'Fran + Cami = total de Detalle Ambos del mes (' + totAmbos + ')');
  check(nMovs(d) === nAmbos && nMovs(pc) === nAmbos, 'cada uno ve los ' + nAmbos + ' gastos compartidos del mes');
  const lStrk = d.pasos.find(p => p.clave === 'fijos').lineas.concat(d.pasos.find(p => p.clave === 'variables').lineas);
  check(lStrk.every(l => Math.abs(l.movs.reduce((t, m) => t + m.parte, 0) - l.importe) < 0.05), 'cada línea suma sus gastos');
  check(pc.ingresos.esperado === 1850 && pc.pasos[0].importe === Math.max(1850, pc.ingresos.cobrado) && Math.abs(pc.pasos[5].importe + pc.pasos[6].importe - 0.33 * pc.pasos[0].importe) < 0.02, 'Cami: a cobrar hasta su esperado (1850) y ahorro 33%');
  // Vista compartida (Ambos): suma a los dos
  const pa = post({ token, action: 'presupuesto', mes: key, usuario: 'Ambos' }).data;
  print('  ambos: ' + JSON.stringify(pa.pasos.map(p => [p.clave, p.importe])) + ' disponible ' + pa.disponible);
  check(pa.usuario === 'Ambos' && Math.abs(pa.pasos[0].importe - d.pasos[0].importe - pc.pasos[0].importe) < 0.02, 'Ambos: ingresos = los de Fran + los de Cami');
  check(Math.abs(partes(pa) - totAmbos) < 0.05 && nMovs(pa) === nAmbos, 'Ambos: lo compartido completo, cada gasto una vez');
  const pers = dd => dd.pasos.slice(1, 5).reduce((s, p) => s + p.lineas.reduce((t, l) => t + l.personal, 0), 0);
  check(Math.abs(pers(pa) - pers(d) - pers(pc)) < 0.05, 'Ambos: personales de los dos');
  check(pa.pasos[0].lineas.every(l => /^(Fran|Cami) · /.test(l.nombre) || l.estimado), 'Ambos: cada ingreso dice de quién es');
  const resA = pa.pasos.slice(1).reduce((s, p) => s + p.importe, 0);
  check(Math.abs(pa.disponible - (pa.pasos[0].importe - resA)) < 0.02, 'Ambos: disponible = ingresos − todo lo demás');
  _cache.config = null;
}
post({ token, action: 'sync', items: ['vj1', 'vj2', 'vj3'].map(id => ({ id, estado: 'borrado', editado_en: '2099-01-01T00:00:00Z' })) });

print('\n# Ahorros ESP: fila del mes');
(function () {
  const ssF = FAKE[SHEET_FRAN_ID];
  ssF.sheets = ssF.sheets.filter(x => x.name !== 'Ahorros ESP');
  const filas = [
    ['', 'Manual', 'Auto', 'Calcular', 'Calcular', 'Auto', ''],
    ['Mes', 'EUR Santander', 'Total', ' BTC en EUR ', ' ETH en EUR ', 'Deuda', 'Otra'],
    [new Date(2026, 10, 1), 100, 'f', 50, 20, '', 'x'],
    [new Date(2026, 11, 1), 200, 'f', 60, 30, '', 'x'],
    [new Date(2027, 0, 1), '', '', '', '', '', ''],
  ];
  const sh = new FakeSheet(ssF, 'Ahorros ESP', filas, 1000, 26);
  ssF.sheets.push(sh);
  sh.formulas['4,3'] = '=SUM(R[0]C[-1]:R[0]C[1])';
  _props.AHORROS_CANT_BTC = '0.09'; _props.AHORROS_CANT_ETH = '0.5';
  const llamadas = [];
  globalThis.UrlFetchApp = { fetch(url) {
    llamadas.push(url);
    if (url.indexOf('coingecko') >= 0 && url.indexOf('bitcoin') >= 0) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ market_data: { current_price: { usd: 60000 } } }) };
    if (url.indexOf('coingecko') >= 0) return { getResponseCode: () => 429, getContentText: () => '' };
    const t = Date.UTC(2027, 0, 1) / 1000;   // kraken: ETH
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ result: { XETHZUSD: [[t, '2000.0', '0', '0', '0']], last: t } }) };
  } };
  check(completarFilaAhorros_(new Date(2027, 0, 1)).omitido, 'el día 1 no hace nada');
  const r = completarFilaAhorros_(new Date(2027, 0, 2, 7));
  check(r.fila === 5 && r.modelo === 4, 'usa la fila de enero y copia de diciembre');
  check(sh._get(5, 2) === '', 'Manual queda vacío');
  check(sh.formulas['5,3'] === '=SUM(R[0]C[-1]:R[0]C[1])', 'Auto copia la fórmula del último mes completo');
  check(sh.formulas['5,6'] === undefined && sh._get(5, 6) === '', 'Auto sin fórmula en el modelo no se toca');
  check(sh._get(5, 4) === 4590, 'BTC = 60000 × 0.09 × 0.85 = 4590');
  check(sh._get(5, 5) === 850, 'ETH por Kraken si CoinGecko falla = 2000 × 0.5 × 0.85');
  check(sh._get(5, 7) === '', 'columna sin etiqueta no se toca');
  const n = llamadas.length;
  check(completarFilaAhorros_(new Date(2027, 0, 20)).omitido && llamadas.length === n, 'idempotente: no vuelve a calcular');
  const r2 = completarFilaAhorros_(new Date(2027, 1, 2));
  check(r2.fila === 6 && sh._get(6, 1).getMonth() === 1 && r2.modelo === 4, 'crea la fila de febrero si no existe');
  delete _props.AHORROS_CANT_BTC; delete _props.AHORROS_CANT_ETH;
})();

print('\n# Patrimonio');
(function () {
  const ssF = FAKE[SHEET_FRAN_ID];
  ssF.sheets = ssF.sheets.filter(x => x.name !== 'Ahorros ESP');
  const H = ['Mes', 'EUR Santander', 'Sabadell EUR Compartido', 'Total Compartido EUR', 'CAMI EUR CASH', 'USD cash', 'Solo Fran', 'Solo Cami', ' Patrimonio Neto '];
  const T = ['', 'Manual', 'Manual', 'Auto', 'Manual', 'Manual', 'Auto', 'Auto', 'Auto'];
  const filas = [T, H];
  const hoy = new Date();
  for (let k = 13; k >= 1; k--) {      // 13 meses completos hasta el mes pasado
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1);
    filas.push([d, 100, 50, 50, 10, 5, 1000 + (13 - k) * 10, 500, 2000 + (13 - k) * 100]);
  }
  const sh = new FakeSheet(ssF, 'Ahorros ESP', filas, 1000, 26);
  ssF.sheets.push(sh);
  const mesDe = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const pas = mesDe(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1));
  const p = patrimonio_(pas, 'Fran');
  const pn = p.valores.find(v => v.clave === 'patrimonio');
  check(p.existe && pn.valor === 3200, 'patrimonio neto del mes pasado');
  check(Math.abs(pn.mom - 100 / 3100) < 1e-9, 'variación vs mes anterior');
  check(Math.abs(pn.yoy - 1200 / 2000) < 1e-9, 'variación vs 12 meses antes');
  check(p.campos.map(c => c.nombre).join() === 'EUR Santander,USD cash', 'Fran carga sus campos');
  check(p.campos.find(c => c.nombre === 'USD cash').moneda === 'USD', 'USD cash en dólares');
  const pc = patrimonio_(pas, 'Cami');
  check(pc.campos.map(c => c.nombre).join() === 'Sabadell EUR Compartido,CAMI EUR CASH', 'Cami carga sus 2 + Sabadell');
  check(pc.valores.find(v => v.clave === 'fran').valor === 1120, 'Cami ve todos los valores');
  const act = mesDe(hoy);
  const vacio = patrimonio_(act, 'Fran');
  check(!vacio.existe && vacio.faltan.length === 4, 'mes actual sin fila: faltan los 4 manuales');
  let err = ''; try { patrimonioGuardar_(act, 'Fran', { 3: 10 }); } catch (e) { err = e.message; }
  check(/lo carga Cami/.test(err), 'Fran no puede cargar lo de Cami');
  err = ''; try { patrimonioGuardar_(act, 'Fran', { 4: 10 }); } catch (e) { err = e.message; }
  check(/no es de carga manual/.test(err), 'no se puede pisar una columna Auto');
  const g = patrimonioGuardar_(act, 'Fran', { 2: '1.234,5', 6: 40 });
  const fila = sh.getLastRow();
  check(g.existe && sh._get(fila, 2) === 1234.5 && sh._get(fila, 6) === 40, 'guarda (crea la fila del mes y acepta 1.234,5)');
  check(sh._get(fila, 1).getMonth() === hoy.getMonth() && sh._get(fila, 1).getDate() === 1, 'fila nueva con fecha día 1 del mes');
  check(g.campos.find(c => c.col === 2).valor === 1234.5 && g.faltan.length === 2, 'devuelve lo guardado y lo que falta');
  patrimonioGuardar_(act, 'Fran', { 2: '' });
  check(sh._get(fila, 2) === '', 'vaciar un campo');
  const fut = mesDe(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1));
  err = ''; try { patrimonioGuardar_(fut, 'Cami', { 3: 1 }); } catch (e) { err = e.message; }
  check(/futuro/.test(err), 'no deja cargar meses futuros');
  check(JSON.parse(doPost({ postData: { contents: JSON.stringify({ token, action: 'patrimonio', mes: pas, usuario: 'Cami' }) } }).s).ok, 'acción patrimonio por doPost');
  check(!JSON.parse(doPost({ postData: { contents: JSON.stringify({ token, action: 'patrimonio', mes: pas, usuario: 'Otro' }) } }).s).ok, 'usuario inválido rechazado');
})();

print('\n# Movimientos entre cuentas');
(function () {
  const mov = ss.getSheetByName('Movimientos');
  const nDet = () => TABS_DESTINO.reduce((t, n) => t + hoja_(n).getLastRow(), 0);
  const antes = nDet();
  const hoyK = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const ppAntes = presupuesto_(hoyK, 'Ambos');
  const r = post({ token, action: 'sync', items: [
    { id: 'tr1', cargado_por: 'Cami', tipo: 'Movimiento', fecha: hoyK + '-03', importe_eur: 300, forma_pago: 'Cami Cash', hacia: 'Cash compartido', detalle: 'aporte' },
    { id: 'tr2', cargado_por: 'Fran', tipo: 'Movimiento', fecha: hoyK + '-03', importe_eur: 50, forma_pago: 'Fran Santander', hacia: 'Fran USD cash' },
    { id: 'tr3', cargado_por: 'Fran', tipo: 'Movimiento', fecha: hoyK + '-03', importe_eur: 50, forma_pago: 'Sabadell', hacia: 'Sabadell' },
  ] });
  check(r.ok && r.data[0].ok && r.data[0].destino === '', 'movimiento Cami Cash → Cash compartido guardado, sin copia en Detalle');
  check(!r.data[1].ok && /no permitido/.test(r.data[1].error) && !r.data[2].ok, 'combinaciones no permitidas rechazadas');
  check(String(mov.getRange(1, MOV_COLS.indexOf('hacia') + 1).getValue()) === 'hacia', 'encabezado "hacia" agregado al final de Movimientos');
  const l = post({ token, action: 'list', limite: 200 }).data.find(o => o.id === 'tr1');
  check(l && l.tipo === 'Movimiento' && l.forma_pago === 'Cami Cash' && l.hacia === 'Cash compartido' && l.pagado_por === 'Cami', 'la lista devuelve desde y hacia');
  check(nDet() === antes, 'no agrega filas a Detalle Ambos / Camila / Gastos Fran');
  _cache.config = null;
  const pp = presupuesto_(hoyK, 'Ambos');
  check(pp.pasos[0].importe === ppAntes.pasos[0].importe && pp.disponible === ppAntes.disponible, 'no cambia el presupuesto (ni ingreso ni gasto)');
  check(PARES_TRANSF.length === 46 && PARES_TRANSF.every(p => p.split('>').every(c => CUENTAS_TRANSF.indexOf(c) >= 0)), '46 combinaciones, todas con cuentas conocidas');
  check(post({ token, action: 'bootstrap' }).data.transferencias.pares.length === 46, 'bootstrap manda cuentas y combinaciones');
  const b = post({ token, action: 'sync', items: [{ id: 'tr1', estado: 'borrado', editado_en: '2099-01-01T00:00:00Z' }] });
  check(b.data[0].ok && b.data[0].estado === 'borrado', 'se puede borrar');
})();

print('\nTODO OK');
