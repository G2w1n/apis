/*
 * Caché corta del catálogo en memoria.
 * Sin ella, cada visita al catálogo leía TODOS los productos de Firestore: con un script que pida
 * el catálogo cientos de veces por minuto se agotaría la cuota gratuita (50 000 lecturas/día)
 * y la tienda dejaría de funcionar. Con la caché, Firestore se lee como máximo una vez cada 15 s.
 *
 * El stock sigue siendo exacto: toda venta, cancelación o movimiento borra la caché al terminar.
 * La "generación" evita guardar una lectura vieja que terminó justo después de un cambio.
 */
const VIDA_MS = 15_000;
let generacion = 0;
const entradas = new Map();

export function invalidarCatalogo() {
  generacion++;
  entradas.clear();
}

export async function enCache(clave, leer) {
  const guardado = entradas.get(clave);
  if (guardado && guardado.hasta > Date.now()) return guardado.valor;
  const inicio = generacion;
  const valor = await leer();
  if (inicio === generacion) entradas.set(clave, { valor, hasta: Date.now() + VIDA_MS });
  return valor;
}

// Ejecuta una operación que cambia productos/stock y luego borra la caché (aunque falle)
export async function cambiaCatalogo(operacion) {
  try {
    return await operacion();
  } finally {
    invalidarCatalogo();
  }
}
