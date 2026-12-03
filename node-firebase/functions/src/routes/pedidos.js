import { Router } from 'express';
import * as pedidos from '../services/pedidos.js';
import { autenticar, soloAdmin } from '../middleware/auth.js';
import { validar, validarId } from '../middleware/validar.js';
import { pedidoSchema, estadoSchema } from '../schemas.js';
import { avisarPedido } from '../services/correo.js';

const r = Router();
r.param('id', validarId);
r.use(autenticar);

// Header opcional "Idempotency-Key": si el cliente reenvía la misma petición
// (doble clic, red inestable) recibe el mismo pedido en vez de crear uno duplicado.
r.post('/', validar(pedidoSchema), async (req, res) => {
  const clave = req.get('Idempotency-Key');
  const { pedido, repetido } = await pedidos.crear(req.usuario.id, req.body.items, clave, req.body);
  if (repetido) res.set('Idempotent-Replayed', 'true');
  else avisarPedido(pedido, 'confirmado');
  res.status(repetido ? 200 : 201).json(pedido);
});
r.get('/', async (req, res) => res.json(await pedidos.listar(req.usuario, req.query)));
r.get('/:id', async (req, res) => res.json(await pedidos.obtener(req.params.id, req.usuario)));
r.patch('/:id/estado', soloAdmin, validar(estadoSchema), async (req, res) => {
  const pedido = await pedidos.cambiarEstado(req.params.id, req.body.estado, req.usuario);
  res.json(pedido);
  avisarPedido(pedido);
});
r.post('/:id/cancelar', async (req, res) => {
  const pedido = await pedidos.cancelar(req.params.id, req.usuario);
  res.json(pedido);
  avisarPedido(pedido);
});
export default r;
