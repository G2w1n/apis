// Ficha técnica de cada producto (por SKU). Datos públicos del fabricante.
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

const ESPECIFICACIONES = {
  'LAP-001': { procesador: 'AMD Ryzen 7 7730U (8 núcleos)', ram: 16, almacenamiento: 512, pantalla: '15.6" Full HD IPS', tasa: 60, graficos: 'AMD Radeon integrada', bateria: '57 Wh', peso: 1700, conectividad: 'Wi-Fi 6 · Bluetooth 5.1 · USB-C · HDMI', sistema: 'Windows 11', extra: 'Lector de huella y teclado retroiluminado', uso: 'Estudio, oficina y multitarea' },
  'LAP-002': { procesador: 'Apple M3 (8 núcleos)', ram: 8, almacenamiento: 256, pantalla: '13.6" Liquid Retina 2560×1664', tasa: 60, graficos: 'GPU Apple de 8 núcleos', bateria: '52.6 Wh', autonomia: 18, peso: 1240, conectividad: 'Wi-Fi 6E · Bluetooth 5.3 · 2× Thunderbolt · MagSafe', sistema: 'macOS', extra: 'Sin ventilador: totalmente silenciosa', uso: 'Diseño, programación y movilidad' },
  'LAP-003': { procesador: 'Intel Core i5-12450H (8 núcleos)', ram: 16, almacenamiento: 512, pantalla: '15.6" Full HD IPS', tasa: 144, graficos: 'NVIDIA GeForce RTX 4050 6 GB', bateria: '70 Wh', peso: 2290, conectividad: 'Wi-Fi 6 · Bluetooth 5.3 · HDMI 2.1 · RJ-45', sistema: 'Windows 11', extra: 'Refrigeración mejorada para gaming', uso: 'Gaming y edición de video' },
  'LAP-004': { procesador: 'Intel Core i5-1235U (10 núcleos)', ram: 16, almacenamiento: 512, pantalla: '15.6" Full HD', tasa: 60, graficos: 'Intel Iris Xe', bateria: '42 Wh', peso: 1700, conectividad: 'Wi-Fi 6 · Bluetooth 5.0 · USB-C · HDMI', sistema: 'Windows 11', extra: 'Bisagra que abre 180°', uso: 'Estudio y trabajo diario' },
  'LAP-005': { procesador: 'AMD Ryzen 5 7535HS (6 núcleos)', ram: 16, almacenamiento: 512, pantalla: '15.6" Full HD IPS', tasa: 144, graficos: 'NVIDIA GeForce RTX 4050 6 GB', bateria: '57 Wh', peso: 2100, conectividad: 'Wi-Fi 6 · Bluetooth 5.1 · HDMI 2.1 · RJ-45', sistema: 'Windows 11', extra: 'Doble ventilador y teclado RGB', uso: 'Gaming y streaming' },
  'LAP-006': { procesador: 'Intel Core i7-1355U (10 núcleos)', ram: 16, almacenamiento: 1000, pantalla: '14" Full HD+ 1920×1200', tasa: 60, graficos: 'Intel Iris Xe', bateria: '54 Wh', peso: 1540, conectividad: 'Wi-Fi 6 · Bluetooth 5.2 · USB-C · HDMI', sistema: 'Windows 11', extra: 'Pantalla 16:10, más espacio vertical', uso: 'Oficina, finanzas y programación' },

  'CEL-001': { procesador: 'Exynos 1480', ram: 8, almacenamiento: 256, pantalla: '6.6" Super AMOLED', tasa: 120, camara: 50, bateria: '5000 mAh', carga: 25, peso: 213, resistencia: 'IP67 (agua y polvo)', conectividad: '5G · NFC · Wi-Fi 6', sistema: 'Android 14', extra: 'Marco de aluminio y estabilizador óptico', uso: 'Fotos y uso diario' },
  'CEL-002': { procesador: 'Apple A16 Bionic', ram: 6, almacenamiento: 128, pantalla: '6.1" Super Retina XDR OLED', tasa: 60, camara: 48, bateria: '3349 mAh', carga: 20, peso: 171, resistencia: 'IP68 (agua y polvo)', conectividad: '5G · NFC · USB-C', sistema: 'iOS', extra: 'Dynamic Island y video 4K Dolby Vision', uso: 'Fotos, video y ecosistema Apple' },
  'CEL-003': { procesador: 'Snapdragon 685', ram: 8, almacenamiento: 256, pantalla: '6.67" AMOLED', tasa: 120, camara: 108, bateria: '5000 mAh', carga: 33, peso: 188, resistencia: 'IP54 (salpicaduras)', conectividad: '4G · NFC', sistema: 'Android (HyperOS)', extra: 'Huella en pantalla', uso: 'Mejor relación precio-calidad' },
  'CEL-004': { procesador: 'Snapdragon 6s Gen 3', ram: 8, almacenamiento: 256, pantalla: '6.67" pOLED curva', tasa: 120, camara: 50, bateria: '5000 mAh', carga: 30, peso: 172, resistencia: 'IP52 (salpicaduras)', conectividad: '5G · NFC', sistema: 'Android 14', extra: 'Parlantes estéreo Dolby Atmos', uso: 'Multimedia y redes sociales' },
  'CEL-005': { procesador: 'Exynos 2400', ram: 8, almacenamiento: 256, pantalla: '6.2" Dynamic AMOLED 2X', tasa: 120, camara: 50, bateria: '4000 mAh', carga: 25, peso: 167, resistencia: 'IP68 (agua y polvo)', conectividad: '5G · NFC · Wi-Fi 6E', sistema: 'Android 14', extra: 'Galaxy AI y 7 años de actualizaciones', uso: 'Gama alta compacta' },
  'CEL-006': { procesador: 'MediaTek Dimensity 8300-Ultra', ram: 12, almacenamiento: 512, pantalla: '6.67" AMOLED 1.5K', tasa: 120, camara: 64, bateria: '5000 mAh', carga: 67, peso: 186, resistencia: 'IP54 (salpicaduras)', conectividad: '5G · NFC · Wi-Fi 6', sistema: 'Android (HyperOS)', extra: 'Carga completa en ~45 min', uso: 'Gaming móvil' },

  'ACC-001': { conectividad: 'Bluetooth · receptor Logi Bolt · USB-C', autonomia: 1680, peso: 141, extra: 'Sensor de 8000 DPI y clics silenciosos', uso: 'Productividad y diseño' },
  'ACC-002': { conectividad: 'USB con cable', extra: 'Switches mecánicos rojos, iluminación RGB, formato TKL (87 teclas)', uso: 'Gaming y escritura' },
  'ACC-003': { conectividad: 'Bluetooth 5.2 · multipunto · jack 3.5 mm', autonomia: 30, peso: 250, extra: 'Cancelación de ruido líder; 3 min de carga = 3 h de uso', uso: 'Viajes, oficina y música' },
  'ACC-004': { pantalla: '23.8" IPS Full HD', tasa: 100, conectividad: 'HDMI · VGA', extra: 'AMD FreeSync y modo lectura', uso: 'Oficina, estudio y segunda pantalla' },
  'ACC-005': { conectividad: 'Bluetooth 5.1', autonomia: 12, peso: 550, resistencia: 'IP67 (agua y polvo)', extra: 'Sonido de 30 W con dos parlantes', uso: 'Playa, piscina y reuniones' },
  'ACC-006': { conectividad: 'USB', extra: 'Video 1080p a 30 fps, autoenfoque y micrófono estéreo', uso: 'Clases virtuales y videollamadas' },
};

export const especificaciones = (sku) => ESPECIFICACIONES[sku] ?? null;

export function formatear(campo, v) {
  if (v === undefined || v === null || v === '') return null;
  if (campo.fmt) return campo.fmt(v);
  if (campo.k === 'autonomia' && v >= 240) return `hasta ${Math.round(v / 24)} días`;
  if (campo.k === 'autonomia') return `hasta ${v} h`;
  return campo.u ? `${v} ${campo.u}` : String(v);
}

// Campos con dato en al menos uno de los productos, en orden
export const camposPresentes = (skus) =>
  CAMPOS.filter((c) => skus.some((s) => { const e = ESPECIFICACIONES[s]; return e && e[c.k] !== undefined && e[c.k] !== null; }));
