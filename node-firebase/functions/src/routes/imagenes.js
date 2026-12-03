import { Router } from 'express';
import { col } from '../firebase.js';
import { autenticar, soloAdmin } from '../middleware/auth.js';
import { validar, validarId } from '../middleware/validar.js';
import { imagenSchema } from '../schemas.js';
import { noEncontrado } from '../utils/AppError.js';
import * as auditoria from '../services/auditoria.js';

/*
 * Fotos de productos subidas desde la PC del admin.
 * El navegador las reduce a 800 px en WEBP (~50 KB) y aquí se guardan en Firestore,
 * así no hace falta Firebase Storage (que exige el plan de pago).
 */
const r = Router();
r.param('id', validarId);

r.post('/', autenticar, soloAdmin, validar(imagenSchema), async (req, res) => {
  const [, tipo, base64] = req.body.datos.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  const ref = col.imagenes.doc();
  await ref.set({ tipo, datos: base64, bytes: Buffer.byteLength(base64, 'base64'), usuario_id: req.usuario.id, created_at: new Date() });
  await auditoria.registrar(null, { id: req.usuario.id, ip: req.ip }, 'imagen.subir', 'imagen', ref.id, { tipo });
  // URL absoluta: la tienda está en otro dominio que la API
  res.status(201).json({ id: ref.id, url: `${req.protocol}://${req.get('host')}/api/v1/imagenes/${ref.id}` });
});

r.get('/:id', async (req, res) => {
  const doc = await col.imagenes.doc(req.params.id).get();
  if (!doc.exists) throw noEncontrado('Imagen');
  const { tipo, datos } = doc.data();
  res.set({
    'Content-Type': tipo,
    'Cache-Control': 'public, max-age=31536000, immutable', // una imagen subida nunca cambia: su ID es nuevo
    'Cross-Origin-Resource-Policy': 'cross-origin', // la tienda (otro dominio) puede mostrarla
  });
  res.send(Buffer.from(datos, 'base64'));
});
export default r;
