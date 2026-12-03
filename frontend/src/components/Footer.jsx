import { Link } from 'react-router-dom';
import { Zap } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-borde">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="flex items-center gap-2"><Zap className="h-4 w-4 text-acento" />© {new Date().getFullYear()} Voltec · Tecnología con stock real</p>
        <nav className="flex flex-wrap items-center gap-4">
          <Link to="/catalogo" className="hover:text-white">Catálogo</Link>
          <Link to="/comparar" className="hover:text-white">Comparador</Link>
          <Link to="/mis-pedidos" className="hover:text-white">Mis pedidos</Link>
        </nav>
      </div>
    </footer>
  );
}
