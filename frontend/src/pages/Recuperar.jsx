import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { KeyRound, MailCheck, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { mensajeError } from '../api/cliente.js';
import MedidorPassword, { passwordValida } from '../components/MedidorPassword.jsx';

function Caja({ icono: Icono, titulo, texto, children }) {
  return (
    <div className="mx-auto max-w-md pt-12">
      <div className="tarjeta animate-aparecer p-8">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-acento to-violeta text-slate-950"><Icono className="h-6 w-6" /></span>
          <h1 className="font-display text-2xl font-bold">{titulo}</h1>
          <p className="mt-1 text-sm text-slate-400">{texto}</p>
        </div>
        {children}
      </div>
      <p className="mt-4 text-center text-xs text-slate-500"><Link to="/login" className="hover:text-white">← Volver a ingresar</Link></p>
    </div>
  );
}

// Paso 1: el cliente escribe su correo y recibe un enlace
export function Olvide() {
  const { api } = useAuth();
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null);
  const [error, setError] = useState(null);

  const enviar = async (e) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      setListo((await api('POST', '/auth/olvide', { body: { email } })).datos);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  if (listo) {
    return (
      <Caja icono={MailCheck} titulo="Revisa tu correo" texto={listo.mensaje}>
        <p className="text-center text-sm text-slate-400">El enlace vence en 30 minutos. Si no lo ves, revisa la carpeta de spam o promociones.</p>
        {/* Solo aparece en pruebas locales sin servicio de correo */}
        {listo.enlace_desarrollo && <a href={listo.enlace_desarrollo} className="btn-secundario mt-5 w-full">Abrir enlace (modo pruebas)</a>}
      </Caja>
    );
  }
  return (
    <Caja icono={KeyRound} titulo="¿Olvidaste tu contraseña?" texto="Te enviaremos un enlace para crear una nueva">
      <form className="space-y-4" onSubmit={enviar}>
        <div><label className="etiqueta" htmlFor="email">Email de tu cuenta</label>
          <input id="email" type="email" className="campo" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
        <button className="btn-primario w-full py-3" disabled={enviando}><Send className="h-4 w-4" />{enviando ? 'Enviando…' : 'Enviar enlace'}</button>
      </form>
    </Caja>
  );
}

// Paso 2: desde el enlace del correo, el cliente crea su nueva contraseña
export function Restablecer() {
  const { api } = useAuth();
  const navegar = useNavigate();
  const token = useSearchParams()[0].get('token') ?? '';
  const [password, setPassword] = useState('');
  const [repetir, setRepetir] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    if (!passwordValida(password)) return setError('La contraseña no cumple los requisitos de seguridad');
    if (password !== repetir) return setError('Las contraseñas no coinciden');
    setEnviando(true);
    try {
      const { datos } = await api('POST', '/auth/restablecer', { body: { token, password } });
      toast.success(datos.mensaje);
      navegar('/login');
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return (
      <Caja icono={KeyRound} titulo="Enlace no válido" texto="Abre el enlace completo que te enviamos por correo o solicita uno nuevo.">
        <Link to="/olvide" className="btn-primario w-full py-3">Solicitar otro enlace</Link>
      </Caja>
    );
  }
  return (
    <Caja icono={KeyRound} titulo="Crea tu nueva contraseña" texto="Usa una que no hayas usado antes">
      <form className="space-y-4" onSubmit={guardar}>
        <div>
          <label className="etiqueta" htmlFor="nueva">Nueva contraseña</label>
          <input id="nueva" type="password" className="campo" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <MedidorPassword password={password} />
        </div>
        <div><label className="etiqueta" htmlFor="repetir">Repite la contraseña</label>
          <input id="repetir" type="password" className="campo" required autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} /></div>
        {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
        <button className="btn-primario w-full py-3" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar contraseña'}</button>
      </form>
    </Caja>
  );
}
