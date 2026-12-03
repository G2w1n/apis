import { db, col } from '../firebase.js';
import { AppError } from '../utils/AppError.js';
import { categoriaJSON } from '../utils/serializar.js';
import * as auditoria from './auditoria.js';
import { cambiaCatalogo, enCache } from '../utils/catalogo.js';

export const listar = () => enCache('categorias', async () =>
  (await col.categorias.orderBy('nombre').get()).docs.map((d) => categoriaJSON(d.id, d.data())));

export const crear = (datos, actor) => cambiaCatalogo(() => crearSinCache(datos, actor));
async function crearSinCache({ nombre, descripcion }, actor) {
  const ref = col.categorias.doc();
  const data = { nombre, descripcion, created_at: new Date() };
  try {
    await db.runTransaction(async (tx) => {
      tx.create(col.unicos.doc(`categoria:${nombre.toLowerCase()}`), { categoria_id: ref.id });
      tx.create(ref, data);
      auditoria.registrar(tx, actor, 'categoria.crear', 'categoria', ref.id, { nombre });
    });
  } catch (e) {
    if (e.code === 6) throw new AppError(409, 'CATEGORIA_DUPLICADA', 'Ya existe una categoría con ese nombre');
    throw e;
  }
  return categoriaJSON(ref.id, data);
}
