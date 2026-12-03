// Lectura de Excel (.xlsx) y CSV sin librerías externas.
// Un .xlsx es un ZIP con XML dentro: lo abrimos con DecompressionStream (nativo del navegador)
// y leemos la primera hoja. Devuelve una matriz de filas: [['SKU', 'Nombre', ...], ['LAP-001', ...]]

async function inflar(bytes) {
  const flujo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

// Lee el directorio central del ZIP y devuelve { nombre: () => Promise<texto> }
function leerZip(buffer) {
  const v = new DataView(buffer);
  let fin = buffer.byteLength - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('El archivo no es un Excel válido (.xlsx)');
  const total = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const archivos = {};
  const texto = new TextDecoder();
  for (let i = 0; i < total; i++) {
    const metodo = v.getUint16(p + 10, true);
    const comprimido = v.getUint32(p + 20, true);
    const largoNombre = v.getUint16(p + 28, true);
    const largoExtra = v.getUint16(p + 30, true);
    const largoComentario = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nombre = texto.decode(new Uint8Array(buffer, p + 46, largoNombre));
    archivos[nombre] = async () => {
      const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const datos = new Uint8Array(buffer, inicio, comprimido);
      return texto.decode(metodo === 0 ? datos : await inflar(datos));
    };
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return archivos;
}

// "AB12" → 27 (índice de columna desde 0)
const columna = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function leerXlsx(buffer) {
  const zip = leerZip(buffer);
  const xml = (t) => new DOMParser().parseFromString(t, 'application/xml');
  const compartidos = zip['xl/sharedStrings.xml']
    ? [...xml(await zip['xl/sharedStrings.xml']()).getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent).join(''))
    : [];
  const hoja = Object.keys(zip).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!hoja) throw new Error('El Excel no tiene hojas');
  const filas = [];
  for (const fila of xml(await zip[hoja]()).getElementsByTagName('row')) {
    const valores = [];
    for (const celda of fila.getElementsByTagName('c')) {
      const tipo = celda.getAttribute('t');
      const v = celda.getElementsByTagName('v')[0]?.textContent ?? '';
      let valor;
      if (tipo === 's') valor = compartidos[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = [...celda.getElementsByTagName('t')].map((t) => t.textContent).join('');
      else if (tipo === 'str' || tipo === 'b' || tipo === 'e') valor = v;
      else valor = v === '' ? '' : Number(v);
      valores[columna(celda.getAttribute('r') ?? '')] = valor;
    }
    filas[Number(fila.getAttribute('r')) - 1] = Array.from(valores, (x) => x ?? '');
  }
  return Array.from(filas, (f) => f ?? []);
}

// CSV con "," o ";" (Excel en español guarda con ";"), comillas y saltos de línea dentro de comillas
function leerCsv(texto) {
  texto = texto.replace(/^﻿/, '');
  let separador = ';';
  const primera = texto.split(/\r?\n/, 1)[0];
  if (/^sep=.$/i.test(primera)) { separador = primera[4]; texto = texto.slice(primera.length).replace(/^\r?\n/, ''); }
  else if ((primera.match(/,/g) ?? []).length > (primera.match(/;/g) ?? []).length) separador = ',';
  const filas = [];
  let fila = [];
  let celda = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i++; } else if (c === '"') comillas = false; else celda += c;
    } else if (c === '"') comillas = true;
    else if (c === separador) { fila.push(celda); celda = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(celda); filas.push(fila); fila = []; celda = '';
    } else celda += c;
  }
  if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
  return filas;
}

export async function leerHoja(archivo) {
  if (archivo.size > 5 * 1024 * 1024) throw new Error('El archivo pesa más de 5 MB');
  if (/\.xlsx$/i.test(archivo.name)) return leerXlsx(await archivo.arrayBuffer());
  if (/\.(csv|txt)$/i.test(archivo.name)) return leerCsv(await archivo.text());
  throw new Error('Usa un archivo .xlsx (Excel) o .csv');
}

// ---------- Escritura de .xlsx (ZIP sin compresión + XML) ----------
const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = TABLA_CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function crearZip(archivos) {
  const cod = new TextEncoder();
  const partes = [];
  const central = [];
  let offset = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const n = cod.encode(nombre);
    const d = cod.encode(contenido);
    const crc = crc32(d);
    const cab = new DataView(new ArrayBuffer(30));
    cab.setUint32(0, 0x04034b50, true); cab.setUint16(4, 20, true); cab.setUint16(6, 0x0800, true);
    cab.setUint32(14, crc, true); cab.setUint32(18, d.length, true); cab.setUint32(22, d.length, true); cab.setUint16(26, n.length, true);
    partes.push(new Uint8Array(cab.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), n);
    offset += 30 + n.length + d.length;
  }
  const tam = central.reduce((t, x) => t + x.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  const total = Object.keys(archivos).length;
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, total, true); fin.setUint16(10, total, true);
  fin.setUint32(12, tam, true); fin.setUint32(16, offset, true);
  return new Blob([...partes, ...central, new Uint8Array(fin.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const letra = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

// filas[0] = encabezados (en negrita). Los números se guardan como número para que Excel pueda sumarlos.
export function descargarXlsx(nombre, filas, hoja = 'Productos') {
  const anchos = filas[0].map((_, c) => Math.min(45, Math.max(10, ...filas.map((f) => String(f[c] ?? '').length + 2))));
  const xmlFilas = filas.map((f, r) => `<row r="${r + 1}">${f.map((v, c) => {
    const ref = `${letra(c)}${r + 1}`;
    const estilo = r === 0 ? ' s="1"' : '';
    if (v === null || v === undefined || v === '') return '';
    return typeof v === 'number' && Number.isFinite(v)
      ? `<c r="${ref}"${estilo}><v>${v}</v></c>`
      : `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const blob = crearZip({
    '[Content_Types].xml': `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${x}<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(hoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${x}<styleSheet ${ns}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${x}<worksheet ${ns}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join('')}</cols><sheetData>${xmlFilas}</sheetData></worksheet>`,
  });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
