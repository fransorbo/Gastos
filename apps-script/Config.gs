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
