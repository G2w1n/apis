// Configuración central. En Cloud Functions las variables vienen de functions/.env
const SECRETO_DEMO = 'solo-para-desarrollo-con-emulador';
const usaEmulador = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
// Con la base real (Render, Firebase, serviceAccount local) el secreto es obligatorio:
// si faltara, cualquiera podría firmar tokens de administrador con el valor por defecto.
if (!process.env.JWT_SECRET && !usaEmulador) {
  throw new Error('Falta la variable JWT_SECRET (texto largo y aleatorio). Ver functions/.env.example');
}
if (process.env.JWT_SECRET === 'pon-aqui-un-secreto-largo-y-aleatorio') {
  throw new Error('JWT_SECRET sigue con el valor de ejemplo de .env.example: cámbialo por uno aleatorio');
}
if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32 && !usaEmulador) {
  throw new Error('JWT_SECRET es muy corto: usa al menos 32 caracteres aleatorios');
}

export const config = {
  puerto: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || SECRETO_DEMO,
  jwtExpiracion: process.env.JWT_EXPIRACION || '8h',
  // Límite general de peticiones por IP y por minuto (se puede subir para benchmarks)
  limitePorMinuto: Number(process.env.RATE_LIMIT_POR_MINUTO) || 300,
  // Límite más estricto para login y registro (fuerza bruta y creación masiva de cuentas)
  limiteAuthPorMinuto: Number(process.env.RATE_LIMIT_AUTH_POR_MINUTO) || 30,
  // Orígenes extra permitidos por CORS, separados por comas
  corsExtra: (process.env.CORS_ORIGENES || '').split(',').map((o) => o.trim()).filter(Boolean),
  // Anti-acaparamiento: pedidos sin pagar que puede tener un cliente a la vez,
  // y horas tras las que un pedido pendiente se cancela solo y libera el stock
  maxPedidosPendientes: Number(process.env.MAX_PEDIDOS_PENDIENTES) || 3,
  horasPedidoPendiente: Number(process.env.PEDIDO_PENDIENTE_HORAS) || 48,
  // Cuentas nuevas por IP y por hora (bots que crean cuentas en masa)
  limiteRegistroPorHora: Number(process.env.RATE_LIMIT_REGISTRO_POR_HORA) || 20,
  // Dirección de la tienda: se usa en los enlaces de los correos
  urlTienda: (process.env.URL_TIENDA || 'https://g2w1n-voltec.onrender.com').replace(/\/$/, ''),
  // Correos (Brevo, plan gratis 300/día). Sin estas variables los correos solo se muestran en la consola
  brevoApiKey: process.env.BREVO_API_KEY || '',
  correoRemitente: process.env.CORREO_REMITENTE || '',
  // Con emulador se usa "demo-tienda" (el prefijo "demo-" no necesita credenciales).
  // En la nube el SDK toma el proyecto de Cloud Functions o de la cuenta de servicio.
  proyectoId: process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
    || (process.env.FIRESTORE_EMULATOR_HOST ? 'demo-tienda' : undefined),
};
