const fs = require('fs');
const path = require('path');
const multer = require('multer');
const ExcelJS = require('exceljs');
const { Router } = require('express');
const { requireAdmin } = require('../adminAuth');

/**
 * Clientes Prisma: negocios de la zona que podrían necesitar el estudio contable.
 * El estudio llega en un Excel (pestaña "Clientes"); acá se guarda en
 * server/data/clientes-prisma.json, que no se versiona, y se hace el seguimiento.
 * Al volver a subir un Excel se actualiza el estudio pero se conservan el
 * estado, las notas y el historial de cada negocio.
 */
const ARCHIVO = path.join(__dirname, '..', 'data', 'clientes-prisma.json');
const ESTADOS = ['Sin contactar', 'Contactado', 'Respondió', 'No respondió', 'Reunión agendada', 'Cliente', 'Descartado'];
const DEL_ESTUDIO = ['nombre', 'rubro', 'zona', 'direccion', 'telefono', 'mapsUrl', 'rating', 'resenas', 'puntaje', 'nivel', 'senales',
  'necesidades', 'observaciones', 'gancho', 'medio', 'mensaje'];
const EDITABLES = ['estado', 'notas', 'mensaje', 'medio', 'telefono', 'proximoPaso'];

let cache = null;
function leer() {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { cache = { clientes: [], importaciones: [] }; }
  return cache;
}
function guardar() {
  fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true });
  fs.writeFileSync(ARCHIVO + '.tmp', JSON.stringify(cache, null, 1));
  fs.renameSync(ARCHIVO + '.tmp', ARCHIVO);
}

const texto = (v, max = 4000) => String(v ?? '').trim().slice(0, max);
const hoy = () => new Date().toISOString().slice(0, 10);
const slug = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

function celda(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if (v.text) return String(v.text);
    if (v.hyperlink) return String(v.hyperlink);
    if (v.result != null) return String(v.result);
  }
  return String(v);
}

async function leerExcel(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const hoja = wb.getWorksheet('Clientes') || wb.worksheets[0];
  if (!hoja) throw new Error('El archivo no tiene hojas.');
  const cab = [];
  hoja.getRow(1).eachCell({ includeEmpty: true }, (c, i) => { cab[i] = celda(c.value).trim(); });
  if (!cab.includes('nombre')) throw new Error('No encontré la columna "nombre". ¿Es el Excel del estudio Clientes Prisma?');
  const filas = [];
  hoja.eachRow((row, n) => {
    if (n === 1) return;
    const f = {};
    cab.forEach((col, i) => { if (col) f[col] = celda(row.getCell(i).value).trim(); });
    if (f.nombre) filas.push(f);
  });
  return filas;
}

const router = Router();
router.use(requireAdmin);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const envolver = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) { res.status(err.status || 400).json({ error: err.message || 'Error' }); }
};

router.get('/', (_req, res) => {
  const d = leer();
  res.json({ clientes: d.clientes, estados: ESTADOS, ultimaImportacion: d.importaciones.at(-1) || null, hoy: hoy() });
});

router.post('/importar', upload.single('archivo'), envolver(async (req, res) => {
  if (!req.file) throw new Error('Elegí el archivo Excel.');
  const filas = await leerExcel(req.file.buffer);
  const d = leer();
  let nuevos = 0, actualizados = 0;
  for (const f of filas) {
    const id = slug(f.id || `${f.nombre}-${f.zona || ''}`);
    const existente = d.clientes.find((c) => c.id === id);
    const estudio = Object.fromEntries(DEL_ESTUDIO.map((k) => [k, texto(f[k])]));
    estudio.puntaje = Number(f.puntaje) || 0;
    estudio.resenas = Number(f.resenas) || 0;
    if (existente) {
      // El estudio se actualiza; lo que escribiste vos (mensaje editado, notas, estado) se respeta.
      const { mensaje, medio, telefono } = existente;
      Object.assign(existente, estudio, existente.editado ? { mensaje, medio, telefono } : {});
      actualizados++;
    } else {
      d.clientes.push({ id, ...estudio, estado: ESTADOS.includes(f.estado) ? f.estado : 'Sin contactar', notas: '', proximoPaso: '', historial: [], creadoEn: new Date().toISOString() });
      nuevos++;
    }
  }
  d.importaciones.push({ fecha: new Date().toISOString(), archivo: texto(req.file.originalname, 200), filas: filas.length });
  guardar();
  res.json({ nuevos, actualizados, total: d.clientes.length });
}));

router.patch('/:id', envolver(async (req, res) => {
  const d = leer();
  const c = d.clientes.find((x) => x.id === req.params.id);
  if (!c) { const e = new Error('No encontré ese cliente.'); e.status = 404; throw e; }
  const b = req.body || {};
  for (const k of EDITABLES) {
    if (!(k in b)) continue;
    if (k === 'estado') {
      if (!ESTADOS.includes(b.estado)) throw new Error('Estado inválido.');
      if (b.estado !== c.estado) {
        c.historial = c.historial || [];
        c.historial.push({ fecha: hoy(), estado: b.estado, medio: texto(b.medioUsado || c.medio, 120) });
        if (b.estado === 'Contactado') c.fechaContacto = hoy();
        if (b.estado === 'Respondió') c.fechaRespuesta = hoy();
      }
      c.estado = b.estado;
    } else {
      c[k] = texto(b[k]);
      if (['mensaje', 'medio', 'telefono'].includes(k)) c.editado = true;
    }
  }
  c.actualizadoEn = new Date().toISOString();
  guardar();
  res.json(c);
}));

router.delete('/:id', (req, res) => {
  const d = leer();
  d.clientes = d.clientes.filter((x) => x.id !== req.params.id);
  guardar();
  res.json({ ok: true });
});

module.exports = { prospectosRouter: router, ESTADOS };
