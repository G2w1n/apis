import { db, col } from '../firebase.js';
import { AppError, noEncontrado } from '../utils/AppError.js';
import { leerPaginacion, paginar } from '../utils/paginacion.js';
import { productoJSON } from '../utils/serializar.js';
import * as auditoria from './auditoria.js';
import { cambiaCatalogo, enCache } from '../utils/catalogo.js';

const ORDENES = { nombre: 'nombre', precio: 'precio', stock: 'stock', creado: 'created_at' };

/*
 * Firestore solo permite filtros de rango sobre un campo por consulta y no tiene
 * búsqueda por texto. Para un catálogo de tamaño moderado filtramos en memoria;
 * en producción con miles de productos se usaría Algolia/Typesense o índices compuestos.
 */
// Productos activos (leídos de Firestore como máximo cada 15 s; ver utils/catalogo.js)
const activos = () => enCache('activos', async () =>
  (await col.productos.where('activo', '==', true).get()).docs.map((d) => productoJSON(d.id, d.data())));

export async function listar(query) {
  let items = [...(await activos())];

  const q = (query.q || '').toString().trim().toLowerCase();
  if (q) items = items.filter((p) => p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  if (query.categoria) items = items.filter((p) => p.categoria?.id === String(query.categoria));
  if (query.precio_min) items = items.filter((p) => p.precio >= Number(query.precio_min));
  if (query.precio_max) items = items.filter((p) => p.precio <= Number(query.precio_max));
  if (query.bajo_stock === 'true') items = items.filter((p) => p.bajo_stock);

  const orden = (query.orden || 'nombre').toString();
  const campo = ORDENES[orden.replace(/^-/, '')] || 'nombre';
  const dir = orden.startsWith('-') ? -1 : 1;
  items.sort((a, b) => (a[campo] > b[campo] ? dir : a[campo] < b[campo] ? -dir : 0));

  return paginar(items, leerPaginacion(query));
}

export async function obtener(id) {
  const enCatalogo = (await activos()).find((p) => p.id === id);
  if (enCatalogo) return enCatalogo;
  const doc = await col.productos.doc(id).get();
  if (!doc.exists || !doc.data().activo) throw noEncontrado('Producto');
  return productoJSON(doc.id, doc.data());
}

async function leerCategoria(tx, categoriaId) {
  if (!categoriaId) return { categoria_id: null, categoria_nombre: null };
  const cat = await tx.get(col.categorias.doc(categoriaId));
  if (!cat.exists) throw new AppError(422, 'CATEGORIA_INVALIDA', 'La categoría indicada no existe');
  return { categoria_id: cat.id, categoria_nombre: cat.data().nombre };
}

export const crear = (datos, actor) => cambiaCatalogo(() => crearSinCache(datos, actor));
async function crearSinCache(datos, actor) {
  const ref = col.productos.doc();
  const ahora = new Date();
  const { categoria_id, ...resto } = datos;
  let producto;
  try {
    await db.runTransaction(async (tx) => {
      const categoria = await leerCategoria(tx, categoria_id);
      // Desnormalizamos el nombre de la categoría: en NoSQL se evita hacer "joins"
      producto = { ...resto, ...categoria, activo: true, created_at: ahora, updated_at: ahora };
      tx.create(col.unicos.doc(`sku:${resto.sku}`), { producto_id: ref.id });
      tx.create(ref, producto);
      auditoria.registrar(tx, actor, 'producto.crear', 'producto', ref.id, { sku: producto.sku, nombre: producto.nombre, precio: producto.precio, stock: producto.stock });
      if (producto.stock > 0) {
        tx.create(col.movimientos.doc(), {
          producto_id: ref.id, producto_nombre: producto.nombre, tipo: 'entrada',
          cantidad: producto.stock, stock_resultante: producto.stock, motivo: 'Stock inicial',
          usuario_id: actor?.id ?? null, created_at: ahora,
        });
      }
    });
  } catch (e) {
    if (e.code === 6) throw new AppError(409, 'SKU_DUPLICADO', `Ya existe un producto con SKU ${resto.sku}`);
    throw e;
  }
  return productoJSON(ref.id, producto);
}

export const actualizar = (id, cambios, actor) => cambiaCatalogo(() => actualizarSinCache(id, cambios, actor));
async function actualizarSinCache(id, cambios, actor) {
  const ref = col.productos.doc(id);
  let resultado;
  try {
    await db.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      if (!doc.exists || !doc.data().activo) throw noEncontrado('Producto');
      const actual = doc.data();
      const { categoria_id, ...resto } = cambios;
      const extra = categoria_id !== undefined ? await leerCategoria(tx, categoria_id) : {};

      if (resto.sku && resto.sku !== actual.sku) {
        tx.create(col.unicos.doc(`sku:${resto.sku}`), { producto_id: id });
        tx.delete(col.unicos.doc(`sku:${actual.sku}`));
      }
      const datos = { ...resto, ...extra, updated_at: new Date() };
      tx.update(ref, datos);
      const cambiado = auditoria.diferencias(actual, datos);
      if (Object.keys(cambiado).length) auditoria.registrar(tx, actor, 'producto.actualizar', 'producto', id, { cambios: cambiado });
      resultado = { ...actual, ...datos };
    });
  } catch (e) {
    if (e.code === 6) throw new AppError(409, 'SKU_DUPLICADO', `Ya existe un producto con SKU ${cambios.sku}`);
    throw e;
  }
  return productoJSON(id, resultado);
}

// Borrado lógico: el producto desaparece del catálogo pero los pedidos y el kardex conservan su historia
export const eliminar = (id, actor) => cambiaCatalogo(() => eliminarSinCache(id, actor));
async function eliminarSinCache(id, actor) {
  const ref = col.productos.doc(id);
  await db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists || !doc.data().activo) throw noEncontrado('Producto');
    tx.update(ref, { activo: false, updated_at: new Date() });
    auditoria.registrar(tx, actor, 'producto.eliminar', 'producto', id, { sku: doc.data().sku, nombre: doc.data().nombre });
  });
}

/*
 * Importación masiva (Excel/CSV convertido a filas en el navegador).
 * Por cada fila: si el SKU ya existe se actualiza (precio, nombre, ficha…; el stock no se toca),
 * si no existe se crea. Una fila con error no detiene a las demás: se informa cuál falló y por qué.
 */
export async function importar(filas, actor, { esquemaFila, esquemaNuevo }) {
  const categorias = new Map();
  for (const d of (await col.categorias.get()).docs) categorias.set(d.data().nombre.trim().toLowerCase(), d.id);

  const resultado = { creados: 0, actualizados: 0, errores: [] };
  for (const [i, fila] of filas.entries()) {
    const numero = i + 2; // fila 1 del Excel = encabezados
    const r = esquemaFila.safeParse(fila);
    if (!r.success) {
      resultado.errores.push({ fila: numero, sku: fila?.sku ?? null, mensaje: r.error.issues.map((x) => `${x.path.join('.') || 'fila'}: ${x.message}`).join('; ') });
      continue;
    }
    const { categoria, ...datos } = r.data;
    let categoria_id;
    if (categoria) {
      categoria_id = categorias.get(categoria.toLowerCase());
      if (!categoria_id) { resultado.errores.push({ fila: numero, sku: datos.sku, mensaje: `La categoría "${categoria}" no existe` }); continue; }
    }
    try {
      const existente = (await col.productos.where('sku', '==', datos.sku).limit(1).get()).docs.find((d) => d.data().activo);
      if (existente) {
        // Solo se cambian las columnas que vinieron con dato (una celda vacía no borra nada).
        // El stock no se toca: solo cambia con movimientos (kardex). La ficha se combina con la actual.
        const cambios = Object.fromEntries(Object.entries(datos).filter(([k]) => k !== 'stock' && k !== 'sku' && k in fila));
        if (cambios.especificaciones) cambios.especificaciones = { ...(existente.data().especificaciones ?? {}), ...cambios.especificaciones };
        await actualizar(existente.id, { ...cambios, ...(categoria_id && { categoria_id }) }, actor);
        resultado.actualizados++;
      } else {
        const nuevo = esquemaNuevo.safeParse(fila);
        if (!nuevo.success) {
          resultado.errores.push({ fila: numero, sku: datos.sku, mensaje: `Producto nuevo: ${nuevo.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}` });
          continue;
        }
        const { categoria: _c, ...completo } = nuevo.data;
        await crear({ ...completo, ...(categoria_id && { categoria_id }) }, actor);
        resultado.creados++;
      }
    } catch (e) {
      resultado.errores.push({ fila: numero, sku: datos.sku, mensaje: e.message });
    }
  }
  return resultado;
}
