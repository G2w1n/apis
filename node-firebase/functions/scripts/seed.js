// Borra los datos y carga ../../shared/seed.json (datos de ejemplo compartidos con las pruebas)
import { readFile } from 'node:fs/promises';
import { db, col, exigirCredenciales } from '../src/firebase.js';
import * as usuarios from '../src/services/usuarios.js';
import * as categorias from '../src/services/categorias.js';
import * as productos from '../src/services/productos.js';
import bcrypt from 'bcryptjs';
import { passwordFuerte } from '../src/schemas.js';
import { FieldValue } from '../src/firebase.js';

exigirCredenciales();

const seed = JSON.parse(await readFile(new URL('../../../shared/seed.json', import.meta.url)));

/*
 * Contraseña real del administrador.
 * La de seed.json (Admin123*) es pública en GitHub y solo sirve para pruebas locales.
 * En producción se define la variable ADMIN_PASSWORD en Render: al arrancar se aplica
 * y se cierran todas las sesiones de admin abiertas con la contraseña anterior.
 */
async function aplicarPasswordAdmin() {
  const nueva = process.env.ADMIN_PASSWORD;
  const admin = (await col.usuarios.where('email', '==', 'admin@tienda.pe').limit(1).get()).docs[0];
  if (!admin) return;
  if (!nueva) {
    if (!process.env.FIRESTORE_EMULATOR_HOST && await bcrypt.compare('Admin123*', admin.data().password_hash)) {
      console.warn('⚠ ATENCIÓN: el admin usa la contraseña pública de ejemplo. Define ADMIN_PASSWORD en Render.');
    }
    return;
  }
  const valida = passwordFuerte.safeParse(nueva);
  if (!valida.success) {
    console.error(`✗ ADMIN_PASSWORD no se aplicó: ${valida.error.issues.map((i) => i.message).join('; ')}`);
    return;
  }
  if (await bcrypt.compare(nueva, admin.data().password_hash)) return; // ya está aplicada
  await admin.ref.update({ password_hash: await bcrypt.hash(nueva, 10), sesion_version: FieldValue.increment(1) });
  console.log('✓ Contraseña del admin actualizada desde ADMIN_PASSWORD (se cerraron las sesiones anteriores)');
}

// --si-vacio: no toca nada si ya hay usuarios (para ejecutarlo en cada arranque en la nube)
if (process.argv.includes('--si-vacio') && !(await col.usuarios.limit(1).get()).empty) {
  // Base ya cargada: no se borra nada. Solo se agregan los productos nuevos del seed (por SKU)
  // y se asignan las imágenes y fichas técnicas de ejemplo a los productos que aún no las tienen
  const admin = (await col.usuarios.where('email', '==', 'admin@tienda.pe').limit(1).get()).docs[0];
  let agregados = 0;
  if (admin) {
    const cats = {};
    for (const d of (await col.categorias.get()).docs) cats[d.data().nombre] = d.id;
    for (const { categoria, ...p } of seed.productos) {
      if (!(await col.productos.where('sku', '==', p.sku).limit(1).get()).empty) continue;
      cats[categoria] ??= (await categorias.crear(seed.categorias.find((c) => c.nombre === categoria) ?? { nombre: categoria }, { id: admin.id })).id;
      await productos.crear({ ...p, categoria_id: cats[categoria] }, { id: admin.id });
      agregados++;
    }
  }
  let asignadas = 0;
  let fichas = 0;
  for (const { sku, imagen_url: imagen, especificaciones } of seed.productos) {
    const snap = await col.productos.where('sku', '==', sku).get();
    for (const doc of snap.docs) {
      const actual = doc.data();
      const cambios = {};
      if (imagen && !actual.imagen_url) { cambios.imagen_url = imagen; asignadas++; }
      // La ficha técnica solo se carga si el admin aún no escribió una
      if (especificaciones && !Object.keys(actual.especificaciones ?? {}).length) { cambios.especificaciones = especificaciones; fichas++; }
      if (Object.keys(cambios).length) await doc.ref.update(cambios);
    }
  }
  await aplicarPasswordAdmin();
  console.log(`Firestore ya tiene datos: no se ejecuta el seed (productos nuevos: ${agregados}, imágenes asignadas: ${asignadas}, fichas técnicas: ${fichas})`);
  process.exit(0);
}

for (const c of Object.values(col)) await db.recursiveDelete(c);

const ids = {};
for (const u of seed.usuarios) ids[u.email] = (await usuarios.registrar(u, u.rol)).usuario.id;
const cats = {};
for (const c of seed.categorias) cats[c.nombre] = (await categorias.crear(c, { id: ids['admin@tienda.pe'] })).id;
for (const { categoria, ...p } of seed.productos) {
  await productos.crear({ ...p, categoria_id: cats[categoria] }, { id: ids['admin@tienda.pe'] });
}
await aplicarPasswordAdmin();
console.log(`Seed listo: ${seed.usuarios.length} usuarios, ${seed.categorias.length} categorías, ${seed.productos.length} productos`);
process.exit(0);
