import { z } from 'zod';

const texto = (max) => z.string().trim().min(1, 'Es obligatorio').max(max);
const precio = z.number({ error: 'Debe ser un número' }).positive('Debe ser mayor a 0').max(1_000_000)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Máximo 2 decimales');
const entero = (min) => z.number({ error: 'Debe ser un número' }).int('Debe ser entero').min(min);
// IDs de Firestore: solo letras, números, guion y guion bajo. Evita rutas como "x/sub/doc"
export const ID_VALIDO = /^[A-Za-z0-9_-]{1,128}$/;
const id = z.union([z.string(), z.number()]).transform(String).refine((v) => ID_VALIDO.test(v), 'ID inválido');

// Contraseña fuerte: evita claves fáciles de adivinar como "12345678" o "password"
export const passwordFuerte = z.string()
  .min(8, 'Mínimo 8 caracteres').max(72)
  .regex(/[A-Z]/, 'Debe tener al menos una mayúscula')
  .regex(/[a-z]/, 'Debe tener al menos una minúscula')
  .regex(/\d/, 'Debe tener al menos un número')
  .regex(/[^A-Za-z0-9]/, 'Debe tener al menos un símbolo');

export const registroSchema = z.object({
  nombre: texto(100),
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: passwordFuerte,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: z.string().min(1, 'Es obligatorio'),
});

export const categoriaSchema = z.object({
  nombre: texto(60),
  descripcion: z.string().max(300).optional().default(''),
});

export const productoSchema = z.object({
  sku: texto(30).transform((s) => s.toUpperCase()),
  nombre: texto(120),
  descripcion: z.string().max(1000).optional().default(''),
  precio,
  stock: entero(0).optional().default(0),
  stock_minimo: entero(0).optional().default(0),
  categoria_id: id.nullable().optional(),
  // Solo http(s) o rutas relativas: bloquea "javascript:" y otros esquemas peligrosos
  imagen_url: z.string().trim().max(500)
    .regex(/^(https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/, 'Debe ser una URL http(s) o una ruta que empiece con /')
    .nullable().optional(),
  especificaciones: z.lazy(() => especificacionesSchema).optional(),
}).strict();

// Ficha técnica: pares clave → valor (texto o número). Los valores vacíos se descartan.
const especificacionesSchema = z.record(
  z.string().regex(/^[a-z_]{1,30}$/, 'Clave inválida'),
  z.union([z.string().trim().max(200), z.number().finite().min(0).max(10_000_000), z.null()]),
).refine((o) => Object.keys(o).length <= 30, 'Máximo 30 características')
  .transform((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null)));

// Importación masiva desde Excel/CSV: la categoría llega por nombre
export const importarSchema = z.object({
  productos: z.array(z.unknown()).min(1, 'El archivo no tiene filas').max(300, 'Máximo 300 productos por archivo'),
}).strict();
// Para actualizar basta el SKU y las columnas a cambiar; para crear se exige además nombre y precio
export const filaImportarSchema = productoSchema.omit({ categoria_id: true }).partial().extend({
  sku: productoSchema.shape.sku,
  categoria: z.string().trim().max(60).optional(),
}).strict();
export const filaNuevaSchema = productoSchema.omit({ categoria_id: true }).extend({
  categoria: z.string().trim().max(60).optional(),
}).strict();

// Fotos subidas por el admin: data URL de imagen ya comprimida en el navegador (máx. ~700 KB)
export const imagenSchema = z.object({
  datos: z.string().max(950_000, 'La imagen es muy pesada (máx. 700 KB)')
    .regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/, 'Formato no soportado: usa JPG, PNG o WEBP'),
}).strict();

// Recuperar contraseña
export const olvideSchema = z.object({ email: z.string().trim().toLowerCase().email('Email inválido') }).strict();
export const restablecerSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, 'Enlace inválido'),
  password: passwordFuerte,
}).strict();

// El stock NO se edita directamente: solo cambia mediante movimientos (kardex)
export const productoUpdateSchema = productoSchema
  .omit({ stock: true })
  .partial()
  .extend({ stock: z.any().optional() })
  .strict()
  .superRefine((d, ctx) => {
    if (d.stock !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['stock'], message: 'El stock solo se modifica con POST /stock/movimientos' });
    }
    if (Object.keys(d).length === 0) ctx.addIssue({ code: 'custom', message: 'Envíe al menos un campo' });
  });

export const METODOS_PAGO = ['tarjeta', 'yape', 'contraentrega'];

const envioSchema = z.object({
  nombre: texto(100),
  telefono: z.string().trim().regex(/^\+?[0-9 ]{6,15}$/, 'Teléfono inválido'),
  direccion: texto(200),
  distrito: texto(60),
  referencia: z.string().trim().max(200).optional().default(''),
}).strict();

// El pago es simulado: solo se guardan los últimos 4 dígitos; cualquier otro campo (como el número completo) se rechaza
const pagoSchema = z.object({
  metodo: z.enum(METODOS_PAGO, { error: `Debe ser uno de: ${METODOS_PAGO.join(', ')}` }),
  tarjeta_ultimos4: z.string().regex(/^\d{4}$/, 'Deben ser 4 dígitos').optional(),
}).strict().superRefine((p, ctx) => {
  if (p.metodo === 'tarjeta' && !p.tarjeta_ultimos4) ctx.addIssue({ code: 'custom', path: ['tarjeta_ultimos4'], message: 'Es obligatorio para pagar con tarjeta' });
  if (p.metodo !== 'tarjeta' && p.tarjeta_ultimos4) ctx.addIssue({ code: 'custom', path: ['tarjeta_ultimos4'], message: 'Solo aplica a tarjeta' });
});

export const pedidoSchema = z.object({
  items: z.array(z.object({ producto_id: id, cantidad: entero(1).max(1000) }))
    .min(1, 'El pedido debe tener al menos un producto').max(50),
  envio: envioSchema.optional(),
  pago: pagoSchema.optional(),
}).superRefine((p, ctx) => {
  if (p.envio && !p.pago) ctx.addIssue({ code: 'custom', path: ['pago'], message: 'Indica el método de pago' });
  if (p.pago && !p.envio) ctx.addIssue({ code: 'custom', path: ['envio'], message: 'Indica los datos de envío' });
});

export const ESTADOS = ['pendiente', 'pagado', 'enviado', 'entregado', 'cancelado'];
export const estadoSchema = z.object({ estado: z.enum(ESTADOS) });

export const movimientoSchema = z.object({
  producto_id: id,
  tipo: z.enum(['entrada', 'salida']),
  cantidad: entero(1).max(100_000),
  motivo: texto(200),
});
