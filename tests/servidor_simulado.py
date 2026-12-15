"""Servidor local para probar la PWA sin Google: sirve /app y simula el backend en POST /exec.
Uso: python3 tests/servidor_simulado.py app 8765  → abre http://localhost:8765 (URL backend: http://localhost:8765/exec, token: tok123)
POST /offline/on y /offline/off simulan quedarse sin conexión."""
import json, sys, os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial

# Cuentas y combinaciones de Movimiento (copia de Config.gs)
def _transf():
    FS, FR, FC, FT = 'Fran Santander', 'Fran Revolut', 'Fran Cash', 'Fran Trade Republic'
    CS, CR, CC, CM = 'Cami Santander', 'Cami Revolut', 'Cami Cash', 'Cami MyInvestor'
    SB, RC, KC = 'Sabadell', 'Revolut compartido', 'Cash compartido'
    ida = [(FS, SB), (FR, SB), (FC, KC), (FC, SB), (CS, SB), (CR, SB), (CC, KC), (CC, SB), (FS, RC), (FR, RC), (CS, RC), (CR, RC),
           (SB, FS), (SB, FR), (SB, CS), (SB, CR), (KC, FC), (KC, CC), (RC, FS), (RC, FR), (RC, CS), (RC, CR)]
    ambas = [(SB, KC), (SB, RC), (RC, KC), (FS, CS), (FR, CR), (FC, CC), (FS, FC), (FS, FR), (FS, FT), (CS, CC), (CS, CR), (CS, CM)]
    pares = [a + '>' + b for a, b in ida] + [x for a, b in ambas for x in (a + '>' + b, b + '>' + a)]
    return {'cuentas': [FS, FR, FC, FT, CS, CR, CC, CM, SB, RC, KC], 'pares': pares}
TRANSF = _transf()

APP_DIR = sys.argv[1]
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8765
TOKEN = 'tok123'
STATE = {'movs': {}, 'offline': False, 'fijos': [
    {'fila': 2, 'activo': False, 'descripcion': 'Alquiler', 'importe': 1055, 'categoria_app': 'Alquiler', 'personal_o_compartido': 'Compartido', 'pagado_por': 'Fran', 'forma_pago': 'Santander', 'dia_del_mes': 1},
    {'fila': 3, 'activo': False, 'descripcion': 'Gym', 'importe': 60, 'categoria_app': 'Gym', 'personal_o_compartido': 'Compartido', 'pagado_por': 'Fran', 'forma_pago': 'Santander', 'dia_del_mes': 1},
]}

G = [('Vivienda', 'Vivienda_y_Servicios', '🏠'), ('Alimentación', 'Alimentación', '🛒'), ('Transporte', 'Transporte', '🚇'),
     ('Cuidado personal', 'Cuidado_Personal_y_Bienestar', '🧴'), ('Educación', 'Educación', '📚'), ('Ocio', 'Ocio_y_Entretenimiento', '🍻'),
     ('Viajes', 'Viajes_Eventos_Otros', '✈️'), ('Otros', 'Viajes_Eventos_Otros', '🎲')]
SUBS = [('Alquiler', 'Vivienda', '🏠', 'Fijo'), ('Servicios', 'Vivienda', '💡', 'Variable'), ('Hogar compras y mantenimiento', 'Vivienda', '🛋️', 'Variable'),
        ('Supermercado', 'Alimentación', '🛒', 'Variable'), ('Delivery', 'Alimentación', '🛵', 'Variable'), ('Uber,etc', 'Transporte', '🚕', 'Variable'),
        ('Ropa y calzado', 'Cuidado personal', '👕', 'Variable'), ('Educación', 'Educación', '📚', 'Variable'), ('Food & Drinks', 'Ocio', '🍻', 'Variable'),
        ('Regalos', 'Otros', '🎁', 'Variable'), ('Eventos especiales', 'Otros', '🎉', 'Variable'), ('Otros', 'Otros', '🎲', 'Variable'), ('Imprevistos', 'Otros', '⚠️', 'Variable')]
STATE['viajes'] = ['VNZ 26', 'BLX 26', 'ARG 26', 'LNZ 26', 'FRA 26', 'TFE 26', 'EGP 26', 'ROM 26']
def cats():
    gx = {g[0]: g[1] for g in G}
    out = [dict(categoria_app=n, categoria_excel=c, subcategoria_excel='', fijo_o_variable='', icono=i, mostrar='grupo', padre='') for n, c, i in G]
    out += [dict(categoria_app=n, categoria_excel=gx[p], subcategoria_excel=n, fijo_o_variable=fv, icono=i, mostrar='sub', padre=p) for n, p, i, fv in SUBS]
    out.append(dict(categoria_app='Viajes', categoria_excel='Viajes_Eventos_Otros', subcategoria_excel='Viajes', fijo_o_variable='Variable', icono='✈️', mostrar='oculta', padre='Viajes'))
    out += [dict(categoria_app=v, categoria_excel='Viajes_Eventos_Otros', subcategoria_excel='Viajes', fijo_o_variable='Variable', icono='✈️', mostrar='viaje', padre='Viajes') for v in STATE['viajes']]
    for i, c in enumerate(out): c['orden'] = i + 1
    return out

class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        if self.path.startswith('/offline/'):
            STATE['offline'] = self.path.endswith('on'); return self._send({'ok': True})
        if STATE['offline']:
            self.send_response(503); self.end_headers(); return
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])) or b'{}')
        if body.get('token') != TOKEN: return self._send({'ok': False, 'error': 'Token incorrecto'})
        a = body.get('action')
        if a == 'nuevoViaje':
            n = ' '.join(str(body.get('nombre', '')).split()).upper()[:20]
            if not n or n in STATE['viajes']: return self._send({'ok': False, 'error': 'Ya existe "%s"' % n})
            STATE['viajes'].append(n); a = 'bootstrap'
        if a == 'bootstrap':
            return self._send({'ok': True, 'data': {
                'categorias': cats(),
                'formasPago': ['Santander', 'Revolut', 'Cash', 'Sabadell', 'Monedas'],
                'formasPagoPorPersona': {'Fran': ['Santander', 'Revolut', 'Cash', 'Sabadell', 'Monedas'], 'Cami': ['Santander', 'Sabadell', 'Cash', 'Revolut']},
                'reparto': {'Alquiler': {'fran': 1, 'cami': 0}, 'Servicios de Casa': {'fran': 1, 'cami': 0}},
                'pctIngresos': {'2026-10': {'fran': 0.6, 'cami': 0.4}},
                'tiposIngreso': ['Sueldo', 'Paro', 'Extra-freelance', 'Reembolso-devolución', 'Intereses', 'Bizum'],
                'transferencias': TRANSF}})
        if a == 'sync':
            out = []
            for it in body['items']:
                prev = STATE['movs'].get(it['id'])
                if it.get('estado') == 'borrado':
                    if prev: prev['estado'] = 'borrado'
                    out.append({'id': it['id'], 'ok': True, 'estado': 'borrado', 'destino': ''}); continue
                if it['tipo'] == 'Gasto' and not it.get('categoria_app'):
                    out.append({'id': it['id'], 'ok': False, 'error': 'Categoría desconocida'}); continue
                it['estado'] = 'activo'
                dest = '' if it['tipo'] == 'Ingreso' else ('Detalle Ambos!700' if it['personal_o_compartido'] == 'Compartido' else ('Detalle Camila!800' if it['pagado_por'] == 'Cami' else 'Gastos Fran!2'))
                it['destino'] = dest
                STATE['movs'][it['id']] = it
                out.append({'id': it['id'], 'ok': True, 'estado': 'activo', 'destino': dest})
            return self._send({'ok': True, 'data': out})
        if a == 'list':
            l = [m for m in STATE['movs'].values() if m.get('estado') != 'borrado']
            l.sort(key=lambda m: m['creado_en'], reverse=True)
            return self._send({'ok': True, 'data': l})
        if a == 'resumen':
            return self._send({'ok': True, 'data': {'mes': body['mes'], 'usuario': body['usuario'],
                'compartido': [
                    {'nombre': 'Alquiler', 'icono': '🏠', 'categoria_excel': 'Vivienda_y_Servicios', 'subcategoria_excel': 'Alquiler', 'gastado': 1055, 'anterior': 1055, 'ppto': 1055, 'movimientos': [{'id': '', 'detalle': 'alquiler', 'importe': 1055, 'fecha': '', 'cargado_por': ''}]},
                    {'nombre': 'Supermercado', 'icono': '🛒', 'categoria_excel': 'Alimentación', 'subcategoria_excel': 'Supermercado', 'gastado': 280, 'anterior': 310.4, 'ppto': 300, 'movimientos': [
                        {'id': m['id'], 'detalle': (m.get('detalle') or 'Supermercado') + ' [' + m.get('forma_pago', '') + ']', 'importe': m['importe_eur'], 'fecha': m['fecha'], 'cargado_por': m['cargado_por']} for m in STATE['movs'].values() if m.get('estado') != 'borrado' and m.get('categoria_app') == 'Supermercado'
                    ] + [{'id': '', 'detalle': 'EFECTIVO SUPERMERCADOS APROX', 'importe': 200, 'fecha': '', 'cargado_por': ''}]},
                    {'nombre': 'Food & Drinks', 'icono': '🍻', 'categoria_excel': 'Ocio_y_Entretenimiento', 'subcategoria_excel': 'Food & Drinks', 'gastado': 95, 'anterior': 40, 'ppto': 70, 'movimientos': [{'id': '', 'detalle': 'cena', 'importe': 95, 'fecha': '', 'cargado_por': ''}]},
                    {'nombre': 'Viajes', 'icono': '✈️', 'categoria_excel': 'Viajes_Eventos_Otros', 'subcategoria_excel': 'Viajes', 'gastado': 147.6, 'anterior': 63.15, 'ppto': 250, 'viajes': [{'nombre': 'TFE 26', 'gastado': 89.79}, {'nombre': 'Sin viaje', 'gastado': 57.81}], 'movimientos': [{'id': '', 'detalle': 'TFE 26 · cabify ida [Santander]', 'importe': 26.64, 'fecha': '', 'cargado_por': ''}]},
                    {'nombre': 'Delivery', 'icono': '🛵', 'categoria_excel': 'Alimentación', 'subcategoria_excel': 'Delivery', 'gastado': 0, 'anterior': 60, 'ppto': 40, 'movimientos': []}],
                'mesAnterior': '2026-11', 'personal': [{'nombre': 'Ropa', 'icono': '👕', 'categoria_excel': 'C', 'subcategoria_excel': 'Ropa', 'gastado': 45, 'anterior': 0, 'ppto': 100, 'movimientos': []}],
                'totales': {'compartido': 1577.6, 'compartidoPpto': 1675, 'compartidoAnterior': 1528.55, 'personal': 45, 'personalPpto': 100, 'personalAnterior': 0, 'ingresos': 4844, 'ingresosUsuario': 2900}}})
        if a == 'resumenAnio':
            y = int(body['anio']); hasta = 12 if y < 2026 else 12
            def fila(n, ic, sub, g, ant, pm, viajes=None):
                ms = [round(g / hasta, 2)] * hasta + [0] * (12 - hasta); ma = [round(ant / hasta, 2)] * hasta + [0] * (12 - hasta)
                r = {'nombre': n, 'icono': ic, 'categoria_excel': 'X', 'subcategoria_excel': sub, 'gastado': g, 'anterior': ant, 'ppto': pm * 12, 'pptoMensual': pm, 'meses': ms, 'mesesAnterior': ma, 'n': 10}
                if viajes: r['viajes'] = viajes
                return r
            comp = [fila('Alquiler', '🏠', 'Alquiler', 12520, 12360, 1055), fila('Supermercado', '🛒', 'Supermercado', 3480.5, 3920, 300),
                    fila('Viajes', '✈️', 'Viajes', 2210.4, 1300, 250, [{'nombre': 'EGP 26', 'gastado': 726.18}, {'nombre': 'TFE 26', 'gastado': 405.54}, {'nombre': 'Sin viaje', 'gastado': 1078.68}])]
            pers = [fila('Ropa y calzado', '👕', 'Ropa', 640, 980, 100)]
            t = lambda arr, k: round(sum(x[k] for x in arr), 2)
            return self._send({'ok': True, 'data': {'anio': y, 'usuario': body['usuario'], 'hasta': 12, 'compartido': comp, 'personal': pers,
                'viajes': [] if y < 2026 else [
                    {'nombre': 'ARG 26', 'y': 2026, 'm': 3, 'compartido': 2275.06, 'personal': 0, 'total': 2275.06, 'lineas': [
                        {'detalle': '1-Vuelo Arg (con valija grande)', 'importe': 213.06, 'y': 2025, 'm': 9, 'de': 'compartido'},
                        {'detalle': 'iberia asiento check in', 'importe': 37, 'y': 2026, 'm': 4, 'de': 'compartido'}]},
                    {'nombre': 'Granada 26', 'y': 2026, 'm': 3, 'compartido': 0, 'personal': 290.46, 'total': 290.46, 'lineas': [
                        {'detalle': 'GRANADA - alojaimiento 2 noches', 'importe': 128, 'y': 2026, 'm': 3, 'de': 'personal'}]},
                    {'nombre': 'TFE 26', 'y': 2026, 'm': 11, 'compartido': 548.33, 'personal': 0, 'total': 548.33, 'lineas': [
                        {'detalle': 'DEBITO FRACCIONADO - VUELOS X 4 TENERIFE', 'importe': 63.15, 'y': 2026, 'm': 7, 'de': 'compartido'}]}],
                'totales': {'compartido': t(comp, 'gastado'), 'compartidoPpto': t(comp, 'ppto'), 'compartidoAnterior': t(comp, 'anterior'),
                            'personal': t(pers, 'gastado'), 'personalPpto': t(pers, 'ppto'), 'personalAnterior': t(pers, 'anterior')}}})
        if a == 'presupuesto':
            feb = body['mes'] >= '2027-02'
            L = lambda n, ic, c, p: {'nombre': n, 'icono': ic, 'compartido': c, 'personal': p, 'importe': round(c + p, 2), 'movs': ([{'detalle': n + ' [Santander]', 'total': round(c / 0.6, 2), 'parte': c, 'de': 'compartido'}] if c else []) + ([{'detalle': n + ' personal', 'total': p, 'parte': p, 'de': 'personal'}] if p else [])}
            fij = [L('Alquiler', '🏠', 1055, 0), L('Supermercado', '🛒', 74.56, 16), L('Servicios', '💡', 108.59, 0), L('Salud', '💊', 0, 83.5)]
            var = [L('Hogar compras y mantenimiento', '🛋️', 29.59, 0), L('Uber,etc', '🚕', 0, 7.5)]
            gc = [L('Viajes', '✈️', 383.63, 0), L('Entretenimiento', '🎬', 159.82, 0)]
            gp = [L('Entretenimiento', '🎬', 0, 135), L('Food & Drinks', '🍻', 0, 31)]
            t = lambda ls: round(sum(x['importe'] for x in ls), 2)
            ing = 2500 if feb else 1045.5
            pasos = [{'clave': 'ingresos', 'nombre': 'Ingresos', 'tipo': 'ing', 'importe': ing, 'lineas': [{'nombre': 'Paro', 'importe': 1040}, {'nombre': 'Intereses', 'importe': 5.5}] if not feb else [{'nombre': 'A cobrar (estimado)', 'importe': 2500, 'estimado': True}]},
                     {'clave': 'fijos', 'nombre': 'Fijos', 'tipo': 'gas', 'importe': t(fij), 'lineas': fij},
                     {'clave': 'variables', 'nombre': 'Variables', 'tipo': 'gas', 'importe': t(var), 'lineas': var},
                     {'clave': 'gustosC', 'nombre': 'Gustos compartidos', 'tipo': 'gus', 'importe': t(gc), 'lineas': gc},
                     {'clave': 'gustosP', 'nombre': 'Gustos personales', 'tipo': 'gus', 'importe': t(gp), 'lineas': gp}]
            if feb:
                pasos += [{'clave': 'ahorroC', 'nombre': 'Ahorro compartido', 'tipo': 'aho', 'importe': 341.55, 'lineas': []},
                          {'clave': 'ahorroP', 'nombre': 'Ahorro personal', 'tipo': 'aho', 'importe': 483.45, 'lineas': []}]
            disp = round(ing - sum(p['importe'] for p in pasos[1:]), 2)
            return self._send({'ok': True, 'data': {'mes': body['mes'], 'usuario': body['usuario'], 'ingresos': {'cobrado': 0 if feb else ing, 'aCobrar': 2500 if feb else 0, 'esperado': 2500 if feb else 0},
                'meta': 0.33 if feb else 0, 'pct': 0.575, 'aporte': 1035, 'pasos': pasos, 'disponible': disp}})
        if a in ('patrimonio', 'patrimonioGuardar'):
            P = STATE.setdefault('patr', {})
            CAMPOS = [(2, 'EUR Santander', 'EUR', 'Fran'), (3, 'EUR Trade', 'EUR', 'Fran'), (6, 'Sabadell EUR Compartido', 'EUR', 'Cami'),
                      (7, 'Cash EUR Compartido', 'EUR', 'Fran'), (9, 'CAMI EUR CASH', 'EUR', 'Cami'), (12, 'USD cash', 'USD', 'Fran')]
            mes = body['mes']
            vals = P.setdefault(mes, {2: 1506, 3: 15795, 6: 8456, 7: 185, 9: 3650, 12: 50} if mes <= '2026-12' else {})
            if a == 'patrimonioGuardar':
                if mes > '2026-12': pass
                for k, v in (body.get('valores') or {}).items():
                    k = int(k)
                    dueno = next(c[3] for c in CAMPOS if c[0] == k)
                    if dueno != body['usuario']: return self._send({'ok': False, 'error': 'lo carga ' + dueno})
                    if v in ('', None): vals.pop(k, None)
                    else: vals[k] = float(str(v).replace('.', '').replace(',', '.')) if isinstance(v, str) else v
            existe = mes <= '2026-12' or bool(vals)
            V = lambda c, v, mom, yoy: {'clave': c, 'nombre': {'patrimonio': 'Patrimonio neto', 'compartido': 'Total compartido', 'fran': 'Solo Fran', 'cami': 'Solo Cami'}[c], 'valor': v, 'mom': mom, 'yoy': yoy}
            valores = [V('patrimonio', 48956, -0.0515, 0.799), V('compartido', 8641, -0.156, None), V('fran', 27406, -0.0878, 0.67), V('cami', 21550, -0.0009, 0.988)] if existe else [V(c, None, None, None) for c in ('patrimonio', 'compartido', 'fran', 'cami')]
            campos = [{'col': c[0], 'nombre': c[1], 'moneda': c[2], 'duenio': c[3], 'valor': vals.get(c[0])} for c in CAMPOS]
            return self._send({'ok': True, 'data': {'mes': mes, 'existe': existe, 'valores': valores,
                'campos': [c for c in campos if c['duenio'] == body['usuario']],
                'faltan': [{'nombre': c['nombre'], 'duenio': c['duenio']} for c in campos if c['valor'] is None]}})
        if a == 'fijos': return self._send({'ok': True, 'data': STATE['fijos']})
        if a == 'fijoToggle':
            for f in STATE['fijos']:
                if f['fila'] == body['fila']: f['activo'] = body['activo']
            return self._send({'ok': True, 'data': STATE['fijos']})
        return self._send({'ok': False, 'error': 'accion'})
    def do_GET(self):
        if self.path.startswith('/state'): return self._send(STATE)
        return super().do_GET()
    def _send(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

ThreadingHTTPServer(('127.0.0.1', PORT), partial(H, directory=APP_DIR)).serve_forever()
