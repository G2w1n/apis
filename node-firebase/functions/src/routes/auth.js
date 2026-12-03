import { Router } from 'express';
import * as usuarios from '../services/usuarios.js';
import { autenticar } from '../middleware/auth.js';
import { validar } from '../middleware/validar.js';
import { registroSchema, loginSchema, olvideSchema, restablecerSchema } from '../schemas.js';
import { limiteAuth, limiteRegistro } from '../middleware/seguridad.js';

const r = Router();
r.post('/register', limiteAuth, limiteRegistro, validar(registroSchema), async (req, res) => res.status(201).json(await usuarios.registrar(req.body)));
r.post('/login', limiteAuth, validar(loginSchema), async (req, res) => res.json(await usuarios.login(req.body, req.ip)));
r.post('/olvide', limiteAuth, validar(olvideSchema), async (req, res) => res.json(await usuarios.solicitarRestablecer(req.body.email)));
r.post('/restablecer', limiteAuth, validar(restablecerSchema), async (req, res) => res.json(await usuarios.restablecer(req.body)));
r.get('/me', autenticar, async (req, res) => res.json(await usuarios.obtener(req.usuario.id)));
export default r;
