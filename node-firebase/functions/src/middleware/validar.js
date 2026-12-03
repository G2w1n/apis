import { AppError } from '../utils/AppError.js';
import { ID_VALIDO } from '../schemas.js';

// Valida req.body con un esquema Zod y reemplaza el body por los datos limpios
export const validar = (esquema) => (req, _res, next) => {
  const r = esquema.safeParse(req.body ?? {});
  if (!r.success) {
    const detalles = r.error.issues.map((i) => ({ campo: i.path.join('.') || '(body)', mensaje: i.message }));
    return next(new AppError(400, 'VALIDACION', 'Los datos enviados no son válidos', detalles));
  }
  req.body = r.data;
  next();
};

// Para router.param('id', ...): un :id con caracteres raros (por ejemplo "a%2Fb") nunca llega a Firestore
export const validarId = (_req, _res, next, id) =>
  (ID_VALIDO.test(id) ? next() : next(new AppError(404, 'NO_ENCONTRADO', 'Recurso no encontrado')));
