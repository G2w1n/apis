// Servidor standalone (desarrollo local y benchmarks). En Firebase se usa ../index.js
import { app } from './app.js';
import { config } from './config.js';
import { exigirCredenciales, proyectoActivo } from './firebase.js';
import { cancelarVencidos } from './services/pedidos.js';

exigirCredenciales();

app.listen(config.puerto, () => {
  const destino = process.env.FIRESTORE_EMULATOR_HOST ? `emulador ${process.env.FIRESTORE_EMULATOR_HOST}` : `proyecto ${proyectoActivo}`;
  console.log(`API Express + Firestore en http://localhost:${config.puerto}/api/v1 (${destino})`);
});

// Cada 10 minutos se cancelan los pedidos que llevan demasiado tiempo sin pagarse (anti-acaparamiento)
const revisarVencidos = () => cancelarVencidos()
  .then((n) => n && console.log(`Pedidos sin pagar cancelados automáticamente: ${n}`))
  .catch((e) => console.error('Revisión de pedidos vencidos falló:', e.message));
setTimeout(revisarVencidos, 30_000).unref();
setInterval(revisarVencidos, 10 * 60_000).unref();
