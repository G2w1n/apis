import { Router } from 'express';
import { col } from '../firebase.js';
import { autenticar, soloAdmin } from '../middleware/auth.js';
import { validar, validarId } from '../middleware/validar.js';
import { imagenSchema } from '../schemas.js';
import { AppError, noEncontrado } from '../utils/AppError.js';
import * as auditoria from '../services/auditoria.js';

/*
 * Fotos de productos subidas desde la PC del admin.
 * El navegador las reduce a 800 px en WEBP (~50 KB) y aquí se guardan en Firestore,
 * así no hace falta Firebase Storage (que exige el plan de pago).
 */
const r = Router();
r.param('id', validarId);

const MAX_FOTOS_POR_DIA = 100;

// Los primeros bytes ("firma") dicen qué es el archivo de verdad, sin importar lo que declare
function tipoReal(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Las fotos más vistas se guardan en memoria: la tienda no lee Firestore cada vez que alguien abre el catálogo
const enMemoria = new Map();
const MAX_EN_MEMORIA = 60;

r.post('/', autenticar, soloAdmin, validar(imagenSchema), async (req, res) => {
  const [, tipo, base64] = req.body.datos.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  const bytes = Buffer.from(base64, 'base64');
  if (tipoReal(bytes) !== tipo) {
    throw new AppError(400, 'IMAGEN_INVALIDA', 'El archivo no es una imagen JPG, PNG o WEBP válida');
  }
  const ayer = new Date(Date.now() - 24 * 60 * 60_000);
  const hoy = (await col.imagenes.where('created_at', '>=', ayer).count().get()).data().count;
  if (hoy >= MAX_FOTOS_POR_DIA) {
    throw new AppError(429, 'LIMITE_IMAGENES', `Se alcanzó el máximo de ${MAX_FOTOS_POR_DIA} fotos subidas en 24 horas`);
  }
  const ref = col.imagenes.doc();
  await ref.set({ tipo, datos: base64, bytes: bytes.length, usuario_id: req.usuario.id, created_at: new Date() });
  await auditoria.registrar(null, { id: req.usuario.id, ip: req.ip }, 'imagen.subir', 'imagen', ref.id, { tipo });
  // URL absoluta: la tienda está en otro dominio que la API
  res.status(201).json({ id: ref.id, url: `${req.protocol}://${req.get('host')}/api/v1/imagenes/${ref.id}` });
});

r.get('/:id', async (req, res) => {
  let foto = enMemoria.get(req.params.id);
  if (!foto) {
    const doc = await col.imagenes.doc(req.params.id).get();
    if (!doc.exists) throw noEncontrado('Imagen');
    foto = { tipo: doc.data().tipo, bytes: Buffer.from(doc.data().datos, 'base64') };
    if (enMemoria.size >= MAX_EN_MEMORIA) enMemoria.delete(enMemoria.keys().next().value);
    enMemoria.set(req.params.id, foto);
  }
  res.set({
    'Content-Type': foto.tipo,
    'Cache-Control': 'public, max-age=31536000, immutable', // una imagen subida nunca cambia: su ID es nuevo
    'Cross-Origin-Resource-Policy': 'cross-origin', // la tienda (otro dominio) puede mostrarla
  });
  res.send(foto.bytes);
});
export default r;
