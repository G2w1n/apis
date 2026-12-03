import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError } from '../utils/AppError.js';
import { col } from '../firebase.js';

// "v" = versión de sesión de la cuenta. Al cambiar la contraseña se incrementa
// y todos los tokens anteriores dejan de valer (se cierran todas las sesiones).
export const firmarToken = (id, rol, version = 0) =>
  jwt.sign({ rol, v: version }, config.jwtSecret, { subject: id, expiresIn: config.jwtExpiracion, algorithm: 'HS256' });

// Estado actual de cada cuenta (rol y versión de sesión), guardado 30 s en memoria
// para no leer Firestore en cada petición.
const cache = new Map();
const VIDA_CACHE_MS = 30_000;
export const olvidarSesion = (id) => cache.delete(id);

async function estadoCuenta(id) {
  const guardado = cache.get(id);
  if (guardado && guardado.hasta > Date.now()) return guardado;
  const doc = await col.usuarios.doc(id).get();
  const estado = doc.exists
    ? { existe: true, rol: doc.data().rol, version: doc.data().sesion_version ?? 0, hasta: Date.now() + VIDA_CACHE_MS }
    : { existe: false, hasta: Date.now() + VIDA_CACHE_MS };
  if (cache.size > 5000) cache.clear();
  cache.set(id, estado);
  return estado;
}

// Verifica "Authorization: Bearer <token>" y deja req.usuario = { id, rol }
export async function autenticar(req, _res, next) {
  const [tipo, token] = (req.headers.authorization || '').split(' ');
  if (tipo !== 'Bearer' || !token) {
    return next(new AppError(401, 'NO_AUTENTICADO', 'Se requiere un token Bearer'));
  }
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return next(new AppError(401, 'NO_AUTENTICADO', 'Token inválido o expirado'));
  }
  try {
    // El rol se toma de la base de datos (no del token): si se le quita el rol admin a alguien, pierde el acceso al instante
    const cuenta = await estadoCuenta(payload.sub);
    if (!cuenta.existe) return next(new AppError(401, 'NO_AUTENTICADO', 'El usuario ya no existe'));
    if ((payload.v ?? 0) !== cuenta.version) {
      return next(new AppError(401, 'SESION_CERRADA', 'Tu sesión se cerró porque la contraseña cambió. Vuelve a ingresar.'));
    }
    // La IP viaja con el usuario para dejarla en la auditoría
    req.usuario = { id: payload.sub, rol: cuenta.rol, ip: req.ip };
    next();
  } catch (e) {
    next(e);
  }
}

export const soloAdmin = (req, _res, next) =>
  req.usuario?.rol === 'admin'
    ? next()
    : next(new AppError(403, 'PROHIBIDO', 'Solo un administrador puede realizar esta acción'));
