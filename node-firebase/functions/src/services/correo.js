// Envío de correos con la API HTTP de Brevo (plan gratis: 300 correos al día).
// Se usa HTTP y no SMTP porque muchos hostings gratuitos bloquean los puertos SMTP.
// Sin BREVO_API_KEY / CORREO_REMITENTE el correo solo se muestra en la consola (desarrollo).
import { config } from '../config.js';
import { col } from '../firebase.js';

const soles = (n) => `S/ ${Number(n).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const correoConfigurado = () => Boolean(config.brevoApiKey && config.correoRemitente);

// Nunca lanza error: un correo que falla no debe romper una compra ni un cambio de estado
export async function enviar({ para, nombre, asunto, html }) {
  if (!para) return false;
  if (!correoConfigurado()) {
    if (process.env.NODE_ENV !== 'test') console.log(`[correo sin configurar] Para: ${para} · ${asunto}\n${html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400)}`);
    return false;
  }
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Voltec', email: config.correoRemitente },
        to: [{ email: para, ...(nombre && { name: nombre }) }],
        subject: asunto,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`Correo no enviado (${res.status}): ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (e) {
    console.error('Correo no enviado:', e.message);
    return false;
  }
}

// Plantilla común: encabezado Voltec, contenido y botón opcional
function plantilla({ titulo, cuerpo, boton }) {
  return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0b0f17;padding:18px 24px;color:#ffffff;font-size:20px;font-weight:bold">⚡ VOLTEC</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 14px;font-size:20px">${escapar(titulo)}</h1>
${cuerpo}
${boton ? `<p style="margin:24px 0 8px"><a href="${escapar(boton.url)}" style="background:#06b6d4;color:#0b0f17;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px;display:inline-block">${escapar(boton.texto)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:14px 24px;background:#f8fafc;color:#64748b;font-size:12px">Voltec · Tecnología con stock real. Este correo se envió automáticamente, no lo respondas.</td></tr>
</table></td></tr></table></body></html>`;
}

const ESTADOS = {
  pagado: { titulo: 'Recibimos tu pago', texto: 'Estamos preparando tu pedido para el envío.' },
  enviado: { titulo: 'Tu pedido está en camino', texto: 'Ya salió de nuestro almacén y pronto llegará a tu dirección.' },
  entregado: { titulo: 'Pedido entregado', texto: '¡Gracias por comprar en Voltec! Esperamos que lo disfrutes.' },
  cancelado: { titulo: 'Pedido cancelado', texto: 'Tu pedido fue cancelado y el stock se liberó. Si pagaste, te devolveremos el dinero.' },
};

const codigo = (id) => `#${String(id).slice(0, 8).toUpperCase()}`;

export function pedidoConfirmado(usuario, pedido) {
  const filas = pedido.items.map((i) => `<tr><td style="padding:6px 0">${escapar(i.nombre)} × ${i.cantidad}</td><td align="right">${soles(i.subtotal)}</td></tr>`).join('');
  const html = plantilla({
    titulo: `¡Gracias por tu compra, ${usuario.nombre}!`,
    cuerpo: `<p>Registramos tu pedido <b>${codigo(pedido.id)}</b>. Te avisaremos por correo cada vez que cambie de estado.</p>
<table width="100%" style="border-collapse:collapse;font-size:14px;margin-top:12px">${filas}
<tr><td style="padding:6px 0;border-top:1px solid #e2e8f0">Envío</td><td align="right" style="border-top:1px solid #e2e8f0">${pedido.costo_envio ? soles(pedido.costo_envio) : 'Gratis'}</td></tr>
<tr><td style="padding:6px 0;font-weight:bold">Total</td><td align="right" style="font-weight:bold">${soles(pedido.total)}</td></tr></table>`,
    boton: { texto: 'Ver mi pedido', url: `${config.urlTienda}/mis-pedidos` },
  });
  return enviar({ para: usuario.email, nombre: usuario.nombre, asunto: `Pedido ${codigo(pedido.id)} confirmado`, html });
}

export function pedidoEstado(usuario, pedido) {
  const e = ESTADOS[pedido.estado];
  if (!e) return Promise.resolve(false);
  const html = plantilla({
    titulo: e.titulo,
    cuerpo: `<p>Hola ${escapar(usuario.nombre)}, tu pedido <b>${codigo(pedido.id)}</b> ahora está <b>${pedido.estado}</b>.</p><p>${e.texto}</p>`,
    boton: { texto: 'Seguir mi pedido', url: `${config.urlTienda}/mis-pedidos` },
  });
  return enviar({ para: usuario.email, nombre: usuario.nombre, asunto: `Pedido ${codigo(pedido.id)}: ${e.titulo.toLowerCase()}`, html });
}

export function restablecerPassword(usuario, enlace) {
  const html = plantilla({
    titulo: 'Restablece tu contraseña',
    cuerpo: `<p>Hola ${escapar(usuario.nombre)}, recibimos una solicitud para cambiar la contraseña de tu cuenta.</p>
<p>El enlace vence en <b>30 minutos</b> y solo se puede usar una vez. Si no fuiste tú, ignora este correo: tu contraseña no cambiará.</p>`,
    boton: { texto: 'Crear nueva contraseña', url: enlace },
  });
  return enviar({ para: usuario.email, nombre: usuario.nombre, asunto: 'Restablece tu contraseña de Voltec', html });
}

// Busca al dueño del pedido y le envía el correo en segundo plano (no retrasa la respuesta)
export function avisarPedido(pedido, tipo = 'estado') {
  (async () => {
    const doc = await col.usuarios.doc(pedido.usuario_id).get();
    if (!doc.exists) return;
    const usuario = doc.data();
    await (tipo === 'confirmado' ? pedidoConfirmado(usuario, pedido) : pedidoEstado(usuario, pedido));
  })().catch((e) => console.error('Aviso de pedido no enviado:', e.message));
}
