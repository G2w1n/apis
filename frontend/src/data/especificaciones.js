// Características que puede tener la ficha técnica de un producto.
// Los valores se guardan en Firestore (producto.especificaciones) y el admin los edita en Admin → Productos.
// `mejor`: 'max' o 'min' indica qué valor numérico gana en el comparador.

export const CAMPOS = [
  { k: 'procesador', t: 'Procesador' },
  { k: 'ram', t: 'Memoria RAM', u: 'GB', mejor: 'max' },
  { k: 'almacenamiento', t: 'Almacenamiento', mejor: 'max', fmt: (v) => (v >= 1000 ? `${v / 1000} TB` : `${v} GB`) },
  { k: 'pantalla', t: 'Pantalla' },
  { k: 'tasa', t: 'Tasa de refresco', u: 'Hz', mejor: 'max' },
  { k: 'graficos', t: 'Gráficos' },
  { k: 'camara', t: 'Cámara principal', u: 'MP', mejor: 'max' },
  { k: 'bateria', t: 'Batería' },
  { k: 'autonomia', t: 'Autonomía', u: 'h', mejor: 'max' },
  { k: 'carga', t: 'Carga rápida', u: 'W', mejor: 'max' },
  { k: 'peso', t: 'Peso', mejor: 'min', fmt: (v) => (v >= 1000 ? `${(v / 1000).toLocaleString('es-PE')} kg` : `${v} g`) },
  { k: 'resistencia', t: 'Resistencia' },
  { k: 'conectividad', t: 'Conectividad' },
  { k: 'sistema', t: 'Sistema' },
  { k: 'extra', t: 'Destacado' },
  { k: 'uso', t: 'Ideal para' },
];

export function formatear(campo, v) {
  if (v === undefined || v === null || v === '') return null;
  if (campo.fmt) return campo.fmt(v);
  if (campo.k === 'autonomia' && v >= 240) return `hasta ${Math.round(v / 24)} días`;
  if (campo.k === 'autonomia') return `hasta ${v} h`;
  return campo.u ? `${v} ${campo.u}` : String(v);
}

// Campos con dato en al menos una de las fichas, en orden
export const camposPresentes = (fichas) =>
  CAMPOS.filter((c) => fichas.some((f) => f && f[c.k] !== undefined && f[c.k] !== null && f[c.k] !== ''));

// Campos numéricos (se comparan y se escriben como número) y su unidad para el formulario
export const esNumerico = (campo) => Boolean(campo.mejor);
export const unidad = (campo) => ({ almacenamiento: 'GB', peso: 'g', autonomia: 'h' }[campo.k] ?? campo.u ?? '');
