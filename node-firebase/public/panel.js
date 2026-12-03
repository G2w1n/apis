// Lógica del panel de pruebas (archivo aparte para que la CSP prohíba scripts en línea)
// En la nube (Render) las URLs son públicas; en local, localhost. Si Render te asignó otra URL, cámbiala aquí.
const EN_LA_NUBE = !['localhost', '127.0.0.1', ''].includes(location.hostname);
const EN_FIREBASE = /\.(web\.app|firebaseapp\.com)$/.test(location.hostname) || location.port === '5000';
const BACKENDS = [
  ...(EN_FIREBASE ? [{ nombre: 'Este servidor (Firebase)', url: `${location.origin}/api/v1` }] : []),
  { nombre: 'Express + Firestore (Render)', url: 'https://g2w1n-tienda-express.onrender.com/api/v1' },
  ...(EN_LA_NUBE ? [] : [
    { nombre: 'Express + Firestore (local)', url: 'http://localhost:3000/api/v1' },
  ]),
];
const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const estado = {
  base: leer('base', EN_LA_NUBE ? BACKENDS[0].url : 'http://localhost:3000/api/v1'),
  sesiones: leer('sesiones', {}),   // token por backend: los IDs y usuarios son distintos en cada uno
  pagina: 1, carrito: [], claveIdem: crypto.randomUUID(), productos: [],
};
const sesion = () => estado.sesiones[estado.base];
const esAdmin = () => sesion()?.usuario.rol === 'admin';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const soles = (n) => `S/ ${Number(n).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fecha = (iso) => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'medium' });

// Si el usuario cambió de API mientras esta petición seguía en curso, su respuesta se descarta
// (una promesa que nunca se resuelve) para que no pinte datos de la API anterior.
const descartada = () => new Promise(() => {});

async function api(metodo, ruta, body, headers = {}) {
  const base = estado.base;
  let res;
  try {
    res = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(sesion() && { Authorization: `Bearer ${sesion().token}` }), ...headers },
      body: body && JSON.stringify(body),
    });
  } catch (e) {
    if (base !== estado.base) return descartada();
    throw e;
  }
  if (base !== estado.base) return descartada();
  const datos = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && sesion()) { delete estado.sesiones[estado.base]; guardar('sesiones', estado.sesiones); pintarSesion(); }
    const e = new Error(datos?.error?.mensaje || `Error ${res.status}`);
    Object.assign(e, { status: res.status, codigo: datos?.error?.codigo, detalles: datos?.error?.detalles });
    throw e;
  }
  return { datos, headers: res.headers, status: res.status };
}

function toast(texto, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = `msg ${tipo}`;
  el.textContent = texto;
  $('#toast').append(el);
  setTimeout(() => el.remove(), 4000);
}

function detalleError(e) {
  if (e.codigo === 'STOCK_INSUFICIENTE') {
    return e.detalles.map((d) => `${esc(d.nombre)}: pediste ${d.solicitado}, hay ${d.disponible}`).join('<br>');
  }
  if (e.codigo === 'VALIDACION' && e.detalles) return e.detalles.map((d) => `${esc(d.campo)}: ${esc(d.mensaje)}`).join('<br>');
  return esc(e.message);
}

// ---------- Backend y sesión ----------
function pintarBackends() {
  const sel = $('#backend');
  const opciones = BACKENDS;
  sel.innerHTML = opciones.map((b) => `<option value="${esc(b.url)}">${esc(b.nombre)}</option>`).join('');
  if (!opciones.some((b) => b.url === estado.base)) estado.base = opciones[0].url;
  sel.value = estado.base;
}

async function verificarSalud() {
  const punto = $('#salud');
  punto.className = 'punto';
  // El plan gratuito de Render "duerme" el servidor tras 15 min sin uso; la primera petición lo despierta
  $('#info-backend').textContent = estado.base.includes('onrender.com') ? 'conectando… (Render puede tardar ~1 min en despertar)' : 'conectando…';
  try {
    const { datos } = await api('GET', '/health');
    punto.className = 'punto ok';
    $('#info-backend').textContent = `${datos.framework} · ${datos.base_datos}`;
  } catch {
    punto.className = 'punto mal';
    $('#info-backend').textContent = 'sin conexión';
  }
}

function pintarSesion() {
  const s = sesion();
  $('#sesion').innerHTML = s
    ? `<span>${esc(s.usuario.nombre)} <span class="chip ${s.usuario.rol === 'admin' ? 'aviso' : ''}">${esc(s.usuario.rol)}</span></span><button class="sec" id="salir">Salir</button>`
    : `<form id="form-login" style="display:flex;gap:6px;flex-wrap:wrap"><input name="email" type="email" placeholder="email" required autocomplete="username" style="width:170px"><input name="password" type="password" placeholder="contraseña" required autocomplete="current-password" style="width:130px"><button class="sec">Ingresar</button></form>`;
  document.querySelectorAll('[data-admin]').forEach((el) => { el.style.display = esAdmin() ? '' : 'none'; });
  const activa = document.querySelector('nav button.activo');
  if (activa?.hasAttribute('data-admin') && !esAdmin()) mostrarVista('catalogo');
  pintarCarrito();
}

// Sin credenciales escritas en el código: el panel es público y cualquiera podría leerlas
$('#sesion').addEventListener('click', (ev) => {
  if (ev.target.id === 'salir') { delete estado.sesiones[estado.base]; guardar('sesiones', estado.sesiones); pintarSesion(); }
});
$('#sesion').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = new FormData(ev.target);
  try {
    const { datos } = await api('POST', '/auth/login', { email: form.get('email'), password: form.get('password') });
    estado.sesiones[estado.base] = datos;
    guardar('sesiones', estado.sesiones);
    pintarSesion();
    toast(`Sesión iniciada como ${datos.usuario.nombre}`);
  } catch (e) {
    // Sin status = la petición ni siquiera llegó (API apagada, URL equivocada o Render "dormido")
    const pista = e.status === undefined
      ? `No se pudo conectar con ${estado.base}. ¿La API está encendida y es la opción correcta del selector?`
      : e.status === 401 ? 'Usuario o contraseña incorrectos.' : e.message;
    toast(pista, 'mal');
  }
});

$('#backend').addEventListener('change', (ev) => {
  estado.base = ev.target.value;
  guardar('base', estado.base);
  estado.carrito = []; estado.pagina = 1;
  iniciar();
});

// ---------- Navegación ----------
function mostrarVista(id) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('activo', b.dataset.vista === id));
  document.querySelectorAll('section.vista').forEach((s) => s.classList.toggle('activa', s.id === id));
  ({ catalogo: cargarProductos, pedidos: cargarPedidos, stock: cargarStock, reporte: cargarReporte })[id]?.();
}
$('#tabs').addEventListener('click', (ev) => ev.target.dataset.vista && mostrarVista(ev.target.dataset.vista));

// ---------- Catálogo ----------
async function cargarCategorias() {
  try {
    const { datos } = await api('GET', '/categorias');
    const opts = datos.data.map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('');
    $('#filtro-cat').innerHTML = `<option value="">Todas las categorías</option>${opts}`;
    $('#form-cat').innerHTML = `<option value="">(sin categoría)</option>${opts}`;
  } catch {}
}

async function cargarProductos() {
  const qs = new URLSearchParams({ page: estado.pagina, limit: 8, orden: $('#orden').value });
  if ($('#buscar').value) qs.set('q', $('#buscar').value);
  if ($('#filtro-cat').value) qs.set('categoria', $('#filtro-cat').value);
  try {
    const { datos } = await api('GET', `/productos?${qs}`);
    estado.productos = datos.data;
    $('#productos').innerHTML = datos.data.map((p) => `
      <tr>
        <td class="muted">${esc(p.sku)}</td>
        <td>${esc(p.nombre)}<div class="muted">${esc(p.categoria?.nombre || '')}</div></td>
        <td class="num">${soles(p.precio)}</td>
        <td class="num"><span class="chip ${p.stock === 0 ? 'mal' : p.bajo_stock ? 'aviso' : 'ok'}">${p.stock}</span></td>
        <td><button class="sec" data-agregar="${esc(p.id)}" ${p.stock === 0 ? 'disabled' : ''}>Agregar</button>
            ${esAdmin() ? `<button class="sec peligro" data-borrar="${esc(p.id)}" title="Retirar del catálogo">✕</button>` : ''}</td>
      </tr>`).join('') || '<tr><td colspan="5" class="vacio">Sin productos</td></tr>';
    $('#pagina').textContent = `Página ${datos.meta.page} de ${Math.max(1, datos.meta.paginas)} · ${datos.meta.total} productos`;
    $('#prev').disabled = datos.meta.page <= 1;
    $('#next').disabled = datos.meta.page >= datos.meta.paginas;
  } catch (e) {
    $('#productos').innerHTML = `<tr><td colspan="5" class="vacio">No se pudo conectar: ${esc(e.message)}</td></tr>`;
  }
}

let espera;
$('#buscar').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(() => { estado.pagina = 1; cargarProductos(); }, 300); });
$('#filtro-cat').addEventListener('change', () => { estado.pagina = 1; cargarProductos(); });
$('#orden').addEventListener('change', cargarProductos);
$('#prev').addEventListener('click', () => { estado.pagina--; cargarProductos(); });
$('#next').addEventListener('click', () => { estado.pagina++; cargarProductos(); });

$('#productos').addEventListener('click', async (ev) => {
  const id = ev.target.dataset.agregar;
  if (id) {
    const p = estado.productos.find((x) => String(x.id) === id);
    const item = estado.carrito.find((x) => String(x.producto.id) === id);
    item ? item.cantidad++ : estado.carrito.push({ producto: p, cantidad: 1 });
    return pintarCarrito();
  }
  const borrar = ev.target.dataset.borrar;
  if (borrar && confirm('¿Retirar este producto del catálogo?')) {
    try { await api('DELETE', `/productos/${borrar}`); toast('Producto retirado'); cargarProductos(); } catch (e) { toast(e.message, 'mal'); }
  }
});

$('#form-producto').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = Object.fromEntries(new FormData(ev.target));
  const body = { sku: f.sku, nombre: f.nombre, precio: Number(f.precio), stock: Number(f.stock || 0), stock_minimo: Number(f.stock_minimo || 0) };
  if (f.categoria_id) body.categoria_id = f.categoria_id;
  try {
    await api('POST', '/productos', body);
    toast('Producto creado');
    ev.target.reset();
    cargarProductos();
  } catch (e) { toast(e.detalles ? `${e.message}: ${e.detalles.map((d) => d.campo).join(', ')}` : e.message, 'mal'); }
});

// ---------- Carrito ----------
function pintarCarrito() {
  const total = estado.carrito.reduce((s, i) => s + Math.round(i.producto.precio * 100) * i.cantidad, 0) / 100;
  $('#carrito').innerHTML = estado.carrito.length ? `
    <table><tbody>${estado.carrito.map((i, idx) => `
      <tr><td>${esc(i.producto.nombre)}</td>
          <td class="num"><input type="number" min="1" value="${i.cantidad}" data-cant="${idx}" style="width:64px"></td>
          <td><button class="sec peligro" data-quitar="${idx}">✕</button></td></tr>`).join('')}
    </tbody></table>
    <p class="fila" style="justify-content:space-between"><b>Total</b><b>${soles(total)}</b></p>
    <button class="btn" id="confirmar" style="width:100%" ${sesion() ? '' : 'disabled'}>${sesion() ? 'Confirmar pedido' : 'Inicia sesión para comprar'}</button>
    <p class="muted">Idempotency-Key: <code>${estado.claveIdem.slice(0, 8)}…</code> — prueba hacer doble clic: no se duplica.</p>`
    : '<p class="vacio">Agrega productos desde el catálogo.</p>';
}

$('#carrito').addEventListener('input', (ev) => {
  const idx = ev.target.dataset.cant;
  if (idx !== undefined) { estado.carrito[idx].cantidad = Math.max(1, parseInt(ev.target.value, 10) || 1); }
});
$('#carrito').addEventListener('change', () => pintarCarrito());
$('#carrito').addEventListener('click', async (ev) => {
  if (ev.target.dataset.quitar !== undefined) { estado.carrito.splice(ev.target.dataset.quitar, 1); return pintarCarrito(); }
  if (ev.target.id !== 'confirmar') return;
  const items = estado.carrito.map((i) => ({ producto_id: i.producto.id, cantidad: i.cantidad }));
  try {
    const { datos, status } = await api('POST', '/pedidos', { items }, { 'Idempotency-Key': estado.claveIdem });
    $('#msg-carrito').innerHTML = `<div class="msg ok">${status === 200 ? 'Pedido ya registrado (petición repetida)' : 'Pedido creado'} #${esc(String(datos.id).slice(0, 8))} · ${soles(datos.total)}</div>`;
    estado.carrito = []; estado.claveIdem = crypto.randomUUID();
    pintarCarrito(); cargarProductos();
  } catch (e) {
    $('#msg-carrito').innerHTML = `<div class="msg mal"><b>${esc(e.message)}</b><br>${detalleError(e)}</div>`;
  }
});

// ---------- Pedidos ----------
const COLOR_ESTADO = { pendiente: 'aviso', pagado: '', enviado: '', entregado: 'ok', cancelado: 'mal' };
const ACCIONES = { pendiente: [['pagado', 'Marcar pagado']], pagado: [['enviado', 'Enviar']], enviado: [['entregado', 'Entregado']] };

async function cargarPedidos() {
  if (!sesion()) { $('#lista-pedidos').innerHTML = '<tr><td colspan="6" class="vacio">Inicia sesión para ver pedidos.</td></tr>'; return; }
  const qs = new URLSearchParams({ limit: 50 });
  if ($('#filtro-estado').value) qs.set('estado', $('#filtro-estado').value);
  try {
    const { datos } = await api('GET', `/pedidos?${qs}`);
    $('#lista-pedidos').innerHTML = datos.data.map((p) => `
      <tr>
        <td class="muted">${esc(String(p.id).slice(0, 8))}</td>
        <td>${fecha(p.created_at)}</td>
        <td>${p.items.map((i) => `${i.cantidad}× ${esc(i.nombre)}`).join('<br>')}</td>
        <td class="num">${soles(p.total)}</td>
        <td><span class="chip ${COLOR_ESTADO[p.estado]}">${esc(p.estado)}</span></td>
        <td class="fila">
          ${esAdmin() ? (ACCIONES[p.estado] || []).map(([e, t]) => `<button class="sec" data-pedido="${esc(p.id)}" data-estado="${e}">${t}</button>`).join('') : ''}
          ${['pendiente', 'pagado'].includes(p.estado) ? `<button class="sec peligro" data-cancelar="${esc(p.id)}">Cancelar</button>` : ''}
        </td>
      </tr>`).join('') || '<tr><td colspan="6" class="vacio">No hay pedidos.</td></tr>';
  } catch (e) { toast(e.message, 'mal'); }
}
$('#filtro-estado').addEventListener('change', cargarPedidos);
$('#lista-pedidos').addEventListener('click', async (ev) => {
  const { pedido, estado: nuevo, cancelar } = ev.target.dataset;
  try {
    if (pedido) { await api('PATCH', `/pedidos/${pedido}/estado`, { estado: nuevo }); toast(`Pedido → ${nuevo}`); }
    else if (cancelar) { await api('POST', `/pedidos/${cancelar}/cancelar`); toast('Pedido cancelado: el stock fue devuelto'); }
    else return;
    cargarPedidos();
  } catch (e) { toast(e.message, 'mal'); }
});

// ---------- Stock ----------
async function cargarStock() {
  try {
    const { datos } = await api('GET', '/productos?limit=100');
    const opts = datos.data.map((p) => `<option value="${esc(p.id)}">${esc(p.sku)} · ${esc(p.nombre)} (stock ${p.stock})</option>`).join('');
    const actual = $('#kardex-producto').value;
    $('#kardex-producto').innerHTML = opts;
    $('#mov-producto').innerHTML = opts;
    if (actual) $('#kardex-producto').value = actual;
    cargarKardex();
    const { datos: al } = await api('GET', '/stock/alertas');
    $('#alertas').innerHTML = al.data.length ? `<table><tbody>${al.data.map((p) => `
      <tr><td>${esc(p.nombre)}</td><td class="num"><span class="chip ${p.stock === 0 ? 'mal' : 'aviso'}">${p.stock} / mín ${p.stock_minimo}</span></td></tr>`).join('')}</tbody></table>`
      : '<p class="vacio">Todo el inventario está sobre su mínimo.</p>';
  } catch (e) { toast(e.message, 'mal'); }
}

async function cargarKardex() {
  const id = $('#kardex-producto').value;
  if (!id) return;
  const { datos } = await api('GET', `/stock/movimientos?producto_id=${encodeURIComponent(id)}&limit=50`);
  $('#kardex').innerHTML = datos.data.map((m) => `
    <tr><td>${fecha(m.created_at)}</td>
        <td><span class="chip ${m.tipo === 'entrada' ? 'ok' : 'mal'}">${m.tipo}</span></td>
        <td class="num">${m.tipo === 'entrada' ? '+' : '−'}${m.cantidad}</td>
        <td class="num"><b>${m.stock_resultante}</b></td>
        <td class="muted">${esc(m.motivo)}</td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Sin movimientos</td></tr>';
}
$('#kardex-producto').addEventListener('change', cargarKardex);
$('#form-mov').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = Object.fromEntries(new FormData(ev.target));
  try {
    const { datos } = await api('POST', '/stock/movimientos', { ...f, cantidad: Number(f.cantidad) });
    $('#msg-mov').innerHTML = `<div class="msg ok">Registrado. Nuevo saldo: <b>${datos.stock_resultante}</b></div>`;
    $('#kardex-producto').value = f.producto_id;
    cargarStock();
  } catch (e) { $('#msg-mov').innerHTML = `<div class="msg mal">${detalleError(e)}</div>`; }
});

// ---------- Reporte ----------
async function cargarReporte() {
  try {
    const { datos: r } = await api('GET', '/stock/reporte');
    const kpis = [
      ['Ingresos', soles(r.ingresos_totales)], ['Valor del inventario', soles(r.valor_inventario)],
      ['Productos activos', r.total_productos], ['Unidades en stock', r.unidades_en_stock],
      ['Bajo stock mínimo', r.productos_bajo_stock],
      ...Object.entries(r.pedidos_por_estado).map(([e, n]) => [`Pedidos ${e}`, n]),
    ];
    $('#kpis').innerHTML = kpis.map(([t, v]) => `<div class="kpi"><span>${esc(t)}</span><b>${esc(v)}</b></div>`).join('');
    const max = Math.max(1, ...r.mas_vendidos.map((v) => v.unidades));
    $('#vendidos').innerHTML = r.mas_vendidos.map((v) => `
      <div style="margin:10px 0">
        <div class="fila" style="justify-content:space-between"><span>${esc(v.nombre)}</span><span class="muted">${v.unidades} u · ${soles(v.ingresos)}</span></div>
        <div class="barra" style="width:${(v.unidades / max) * 100}%"></div>
      </div>`).join('') || '<p class="vacio">Aún no hay ventas.</p>';
  } catch (e) { toast(e.message, 'mal'); }
}

// ---------- Demo de concurrencia ----------
$('#form-demo').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const boton = ev.target.querySelector('button');
  const { stock, compras } = Object.fromEntries(new FormData(ev.target));
  const n = Number(compras);
  boton.disabled = true;
  $('#resultado-demo').innerHTML = '';
  $('#cuadros').innerHTML = Array.from({ length: n }, (_, i) => `<div class="cuadro" id="c${i}">${i + 1}</div>`).join('');
  try {
    const { datos: p } = await api('POST', '/productos', {
      sku: `DEMO-${Date.now().toString(36).toUpperCase()}`, nombre: 'Producto demo concurrencia', precio: 99.9, stock: Number(stock), stock_minimo: 1,
    });
    const inicio = performance.now();
    // Todas las peticiones salen a la vez: no esperamos una para lanzar la siguiente
    const resultados = await Promise.all(Array.from({ length: n }, (_, i) =>
      api('POST', '/pedidos', { items: [{ producto_id: p.id, cantidad: 1 }] })
        .then(() => { $(`#c${i}`).className = 'cuadro ok'; return true; })
        .catch(() => { $(`#c${i}`).className = 'cuadro mal'; return false; })));
    const ms = Math.round(performance.now() - inicio);
    const aprobadas = resultados.filter(Boolean).length;
    const { datos: final } = await api('GET', `/productos/${p.id}`);
    const correcto = aprobadas === Number(stock) && final.stock === 0;
    $('#resultado-demo').innerHTML = `<div class="msg ${correcto ? 'ok' : 'mal'}">
      <b>${aprobadas}</b> compras aprobadas · <b>${n - aprobadas}</b> rechazadas por falta de stock ·
      stock final <b>${final.stock}</b> · ${ms} ms<br>${correcto ? '✅ Sin sobreventa: se vendió exactamente el stock disponible.' : '❌ Resultado inesperado'}</div>`;
  } catch (e) { $('#resultado-demo').innerHTML = `<div class="msg mal">${esc(e.message)}</div>`; }
  boton.disabled = false;
});

// ---------- Inicio ----------
function iniciar() {
  pintarBackends();
  pintarSesion();
  verificarSalud();
  cargarCategorias();
  const activa = document.querySelector('nav button.activo')?.dataset.vista || 'catalogo';
  mostrarVista(activa);
}
iniciar();
