// Reduce una foto elegida por el admin antes de subirla: máx. 800 px por lado y formato WEBP.
// Una foto de celular de 4 MB queda en ~50-120 KB, así carga rápido en la tienda.
export async function comprimirImagen(archivo, lado = 800) {
  if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) throw new Error('Usa una imagen JPG, PNG o WEBP');
  if (archivo.size > 15 * 1024 * 1024) throw new Error('La imagen pesa más de 15 MB');
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bitmap.width * escala);
  lienzo.height = Math.round(bitmap.height * escala);
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = '#ffffff'; // fondo blanco para PNG transparentes, como las demás fotos
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  bitmap.close?.();
  // Safari antiguo no genera WEBP: en ese caso devuelve PNG y usamos JPEG
  let datos = lienzo.toDataURL('image/webp', 0.82);
  if (!datos.startsWith('data:image/webp')) datos = lienzo.toDataURL('image/jpeg', 0.85);
  if (datos.length > 900_000) throw new Error('La imagen sigue siendo muy pesada; prueba con otra');
  return datos;
}
