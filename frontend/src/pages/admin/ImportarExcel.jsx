import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { mensajeError } from '../../api/cliente.js';
import { Modal } from '../../components/ui.jsx';
import { CAMPOS, esNumerico, unidad } from '../../data/especificaciones.js';
import { descargarXlsx, leerHoja } from '../../utils/excel.js';
import { soles } from '../../utils/formato.js';

// Columnas del Excel: datos del producto + cada característica de la ficha técnica
const COLUMNAS = [
  { k: 'sku', t: 'SKU' },
  { k: 'nombre', t: 'Nombre' },
  { k: 'descripcion', t: 'Descripción' },
  { k: 'precio', t: 'Precio', num: true },
  { k: 'stock', t: 'Stock', num: true },
  { k: 'stock_minimo', t: 'Stock mínimo', num: true },
  { k: 'categoria', t: 'Categoría' },
  { k: 'imagen_url', t: 'Imagen URL' },
  ...CAMPOS.map((c) => ({ k: c.k, t: unidad(c) ? `${c.t} (${unidad(c)})` : c.t, ficha: true, num: esNumerico(c) })),
];

// "Memoria RAM (GB)" → "memoria ram"; así el encabezado puede venir con o sin tildes, unidades o mayúsculas
const normalizar = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const POR_ENCABEZADO = new Map(COLUMNAS.flatMap((c) => [[normalizar(c.t), c], [normalizar(c.k), c]]));

// "S/ 1,299.90" → 1299.9 · "1299,90" → 1299.9
function numero(v) {
  if (typeof v === 'number') return v;
  let t = String(v).replace(/s\/|\s/gi, '');
  if (t.includes(',') && t.includes('.')) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isNaN(n) ? String(v) : n; // si no es número, la API dirá qué está mal
}

function filasAProductos(matriz) {
  const inicio = matriz.findIndex((f) => f.some((c) => String(c).trim() !== ''));
  if (inicio < 0) throw new Error('El archivo está vacío');
  const encabezados = matriz[inicio].map((h) => POR_ENCABEZADO.get(normalizar(h)) ?? null);
  if (!encabezados.some((c) => c?.k === 'sku')) throw new Error('No se encontró la columna "SKU". Usa la plantilla.');
  const desconocidas = matriz[inicio].filter((h, i) => String(h).trim() && !encabezados[i]);
  const productos = [];
  for (const fila of matriz.slice(inicio + 1)) {
    if (!fila.some((c) => String(c).trim() !== '')) continue;
    const p = {};
    const ficha = {};
    encabezados.forEach((col, i) => {
      if (!col) return;
      const valor = typeof fila[i] === 'string' ? fila[i].trim() : fila[i];
      if (valor === '' || valor === undefined) return; // celda vacía: no se envía (no borra el dato actual)
      const final = col.num ? numero(valor) : String(valor);
      if (col.ficha) ficha[col.k] = final; else p[col.k] = final;
    });
    if (Object.keys(ficha).length) p.especificaciones = ficha;
    productos.push(p);
  }
  return { productos, desconocidas };
}

export default function ImportarExcel({ abierto, alCerrar }) {
  const { api } = useAuth();
  const cliente = useQueryClient();
  const entrada = useRef(null);
  const [archivo, setArchivo] = useState(null);
  const [lectura, setLectura] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const reiniciar = () => { setArchivo(null); setLectura(null); setResultado(null); setError(null); };
  const cerrar = () => { reiniciar(); alCerrar(); };

  const plantilla = () => descargarXlsx('plantilla-productos-voltec.xlsx', [
    COLUMNAS.map((c) => c.t),
    ['LAP-100', 'Laptop de ejemplo', 'Core i5, 16 GB, 512 GB SSD', 2899.9, 5, 2, 'Laptops', '', 'Intel Core i5-1335U', 16, 512, '15.6" Full HD IPS', 60],
  ]);

  // Exporta el catálogo actual: se edita en Excel (precios, fichas…) y se vuelve a importar
  const exportar = async () => {
    setOcupado(true);
    try {
      const todos = [];
      for (let page = 1; ; page++) {
        const { datos: r } = await api('GET', `/productos?limit=100&page=${page}&orden=nombre`);
        todos.push(...r.data);
        if (page >= (r.meta?.paginas ?? 1)) break;
      }
      descargarXlsx(`catalogo-voltec-${new Date().toISOString().slice(0, 10)}.xlsx`, [
        COLUMNAS.map((c) => c.t),
        ...todos.map((p) => COLUMNAS.map((c) => (c.ficha ? p.especificaciones?.[c.k]
          : c.k === 'categoria' ? p.categoria?.nombre : p[c.k]) ?? '')),
      ]);
      toast.success(`${todos.length} productos exportados`);
    } catch (e) {
      toast.error(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  };

  const elegir = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    reiniciar();
    setArchivo(f);
    try {
      const l = filasAProductos(await leerHoja(f));
      if (!l.productos.length) throw new Error('El archivo no tiene productos debajo de los encabezados');
      if (l.productos.length > 300) throw new Error('Máximo 300 productos por archivo');
      setLectura(l);
    } catch (err) {
      setError(err.message);
    }
  };

  const importar = async () => {
    setOcupado(true);
    setError(null);
    try {
      const { datos: r } = await api('POST', '/productos/importar', { body: { productos: lectura.productos } });
      setResultado(r);
      cliente.invalidateQueries();
      if (r.creados + r.actualizados > 0) toast.success(`Importación lista: ${r.creados} nuevos, ${r.actualizados} actualizados`);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Modal titulo="Importar productos desde Excel" ancho="max-w-2xl" abierto={abierto} alCerrar={cerrar}
      descripcion="Si el SKU ya existe se actualiza (precio, nombre, ficha…); si no, se crea. El stock de productos existentes no cambia: eso se hace en Inventario.">
      <div className="grid gap-3 sm:grid-cols-2">
        <button className="btn-secundario" onClick={plantilla}><Download className="h-4 w-4" />Descargar plantilla</button>
        <button className="btn-secundario" onClick={exportar} disabled={ocupado}><FileSpreadsheet className="h-4 w-4" />Exportar catálogo actual</button>
      </div>

      <input ref={entrada} type="file" accept=".xlsx,.csv" className="hidden" onChange={elegir} />
      <button onClick={() => entrada.current?.click()}
        className="mt-4 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-borde px-4 py-8 text-center hover:border-acento/60">
        <Upload className="h-7 w-7 text-acento" />
        <span className="font-semibold">{archivo ? archivo.name : 'Elegir archivo Excel (.xlsx) o CSV'}</span>
        <span className="text-xs text-slate-500">Primera fila con los encabezados de la plantilla · máx. 300 productos</span>
      </button>

      {error && <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}

      {lectura && !resultado && (
        <div className="mt-4">
          <p className="text-sm text-slate-300"><b>{lectura.productos.length}</b> productos encontrados. Vista previa:</p>
          {lectura.desconocidas.length > 0 && (
            <p className="mt-1 text-xs text-amber-300">Columnas ignoradas: {lectura.desconocidas.join(', ')}</p>
          )}
          <div className="mt-2 max-h-56 overflow-auto rounded-xl border border-borde">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-panel text-left text-xs uppercase text-slate-500"><tr><th className="p-2">SKU</th><th className="p-2">Nombre</th><th className="p-2 text-right">Precio</th><th className="p-2">Ficha</th></tr></thead>
              <tbody className="divide-y divide-borde/60">
                {lectura.productos.slice(0, 50).map((p, i) => (
                  <tr key={i}>
                    <td className="p-2 font-mono text-xs">{p.sku ?? '—'}</td>
                    <td className="p-2">{p.nombre ?? <span className="text-slate-500">(sin cambio)</span>}</td>
                    <td className="p-2 text-right tabular-nums">{typeof p.precio === 'number' ? soles(p.precio) : p.precio ?? '—'}</td>
                    <td className="p-2 text-xs text-slate-400">{Object.keys(p.especificaciones ?? {}).length} datos</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn-secundario" onClick={reiniciar}>Cancelar</button>
            <button className="btn-primario" onClick={importar} disabled={ocupado}>{ocupado ? 'Importando…' : `Importar ${lectura.productos.length} productos`}</button>
          </div>
        </div>
      )}

      {resultado && (
        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-5 w-5" />{resultado.creados} creados · {resultado.actualizados} actualizados</p>
          {resultado.errores.length > 0 && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-3">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-300"><TriangleAlert className="h-4 w-4" />{resultado.errores.length} filas no se importaron</p>
              <ul className="max-h-40 space-y-1 overflow-auto text-xs text-slate-300">
                {resultado.errores.map((e) => <li key={e.fila}>Fila {e.fila}{e.sku ? ` (${e.sku})` : ''}: {e.mensaje}</li>)}
              </ul>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn-secundario" onClick={reiniciar}>Importar otro</button>
            <button className="btn-primario" onClick={cerrar}>Listo</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
