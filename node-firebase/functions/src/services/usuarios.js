import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import * as correo from './correo.js';
import * as auditoria from './auditoria.js';
import { db, col, FieldValue } from '../firebase.js';
import { AppError } from '../utils/AppError.js';
import { firmarToken, olvidarSesion } from '../middleware/auth.js';
import { usuarioJSON } from '../utils/serializar.js';
import * as intentos from './intentosLogin.js';

export async function registrar({ nombre, email, password }, rol = 'cliente') {
  const ref = col.usuarios.doc();
  const usuario = { nombre, email, rol, password_hash: await bcrypt.hash(password, 10), created_at: new Date() };
  try {
    // El candado "email:..." garantiza que no haya dos cuentas con el mismo correo
    await db.runTransaction(async (tx) => {
      tx.create(col.unicos.doc(`email:${email}`), { usuario_id: ref.id });
      tx.create(ref, usuario);
    });
  } catch (e) {
    if (e.code === 6 /* ALREADY_EXISTS */) throw new AppError(409, 'EMAIL_EN_USO', 'El email ya está registrado');
    throw e;
  }
  return { usuario: usuarioJSON(ref.id, usuario), token: firmarToken(ref.id, rol) };
}

// Hash de relleno: si el email no existe igual se ejecuta bcrypt, así la respuesta tarda lo mismo
const HASH_RELLENO = bcrypt.hashSync('relleno-para-igualar-tiempos', 10);

export async function login({ email, password }, ip) {
  await intentos.verificar(ip, email); // 429 si esta IP + email está bloqueada
  const snap = await col.usuarios.where('email', '==', email).limit(1).get();
  const doc = snap.docs[0];
  const valida = await bcrypt.compare(password, doc ? doc.data().password_hash : HASH_RELLENO);
  if (!doc || !valida) {
    await intentos.registrarFallo(ip, email);
    throw new AppError(401, 'CREDENCIALES_INVALIDAS', 'Email o contraseña incorrectos');
  }
  await intentos.limpiar(ip, email);
  const u = doc.data();
  return { usuario: usuarioJSON(doc.id, u), token: firmarToken(doc.id, u.rol, u.sesion_version ?? 0) };
}

export async function obtener(id) {
  const doc = await col.usuarios.doc(id).get();
  if (!doc.exists) throw new AppError(401, 'NO_AUTENTICADO', 'El usuario ya no existe');
  return usuarioJSON(doc.id, doc.data());
}

// ---------- Recuperar contraseña ----------
// Se guarda solo el hash del token: quien lea la base de datos no puede usar el enlace.
const VIGENCIA_MS = 30 * 60_000;
const MAX_ENLACES_POR_HORA = 3;
const hashToken = (t) => createHash('sha256').update(t).digest('hex');

// Siempre responde lo mismo, exista o no el correo: así nadie puede averiguar qué emails están registrados
export async function solicitarRestablecer(email) {
  const snap = await col.usuarios.where('email', '==', email).limit(1).get();
  const doc = snap.docs[0];
  if (doc) {
    // Máximo 3 enlaces por cuenta cada hora: evita que alguien llene de correos la bandeja de otra persona.
    // Si se pasa del límite la respuesta es la misma (no se revela nada), simplemente no se envía otro correo.
    const previos = await col.restablecer.where('usuario_id', '==', doc.id).get();
    const haceUnaHora = Date.now() - 60 * 60_000;
    const recientes = previos.docs.filter((d) => d.data().created_at.toMillis() > haceUnaHora).length;
    // De paso se borran los enlaces vencidos de esta cuenta
    await Promise.all(previos.docs.filter((d) => d.data().expira.toMillis() < Date.now()).map((d) => d.ref.delete()));
    if (recientes >= MAX_ENLACES_POR_HORA) return { mensaje: MENSAJE_OLVIDE };
    const token = randomBytes(32).toString('hex');
    await col.restablecer.doc(hashToken(token)).set({ usuario_id: doc.id, expira: new Date(Date.now() + VIGENCIA_MS), created_at: new Date() });
    const enlace = `${config.urlTienda}/restablecer?token=${token}`;
    correo.restablecerPassword(doc.data(), enlace); // sin await: la respuesta no revela si el correo existe por lo que tarda
    // Solo con el emulador (pruebas locales sin correo) se devuelve el enlace para poder probar el flujo
    if (process.env.FIRESTORE_EMULATOR_HOST && !correo.correoConfigurado()) return { mensaje: MENSAJE_OLVIDE, enlace_desarrollo: enlace };
  }
  return { mensaje: MENSAJE_OLVIDE };
}
const MENSAJE_OLVIDE = 'Si el correo está registrado, te enviamos un enlace para crear una nueva contraseña.';

export async function restablecer({ token, password }) {
  const ref = col.restablecer.doc(hashToken(token));
  const passwordHash = await bcrypt.hash(password, 10);
  let usuarioId;
  await db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists || doc.data().expira.toMillis() < Date.now()) {
      throw new AppError(400, 'ENLACE_INVALIDO', 'El enlace venció o ya fue usado. Solicita uno nuevo.');
    }
    const usuarioRef = col.usuarios.doc(doc.data().usuario_id);
    const usuario = await tx.get(usuarioRef);
    if (!usuario.exists) throw new AppError(400, 'ENLACE_INVALIDO', 'El enlace venció o ya fue usado. Solicita uno nuevo.');
    // sesion_version + 1: se cierran todas las sesiones abiertas (por si alguien había robado una)
    tx.update(usuarioRef, { password_hash: passwordHash, sesion_version: FieldValue.increment(1) });
    tx.delete(ref); // un solo uso
    usuarioId = usuario.id;
    auditoria.registrar(tx, { id: usuario.id }, 'usuario.restablecer_password', 'usuario', usuario.id, {});
  });
  olvidarSesion(usuarioId);
  return { mensaje: 'Contraseña actualizada. Ya puedes iniciar sesión.' };
}
