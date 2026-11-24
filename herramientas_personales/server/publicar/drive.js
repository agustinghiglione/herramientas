const fs = require('fs');
const path = require('path');
const { randomBytes } = require('node:crypto');

/**
 * Carpeta de contenido en Drive, a través del Apps Script contenido_drive.gs.
 * Para descargar un archivo, el script lo comparte por link un momento y después lo vuelve a cerrar.
 */
const TMP = path.join(__dirname, '..', 'data', 'publicar-tmp');

function configurado() {
  return Boolean(process.env.CONTENIDO_SCRIPT_URL && process.env.CONTENIDO_SCRIPT_CLAVE);
}

async function pedir(accion, datos = {}) {
  if (!configurado()) throw new Error('Falta conectar la carpeta de contenido: CONTENIDO_SCRIPT_URL y CONTENIDO_SCRIPT_CLAVE en .env.local.');
  const ctrl = new AbortController();
  const corte = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(process.env.CONTENIDO_SCRIPT_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ clave: process.env.CONTENIDO_SCRIPT_CLAVE, accion, ...datos }), redirect: 'follow', signal: ctrl.signal,
    });
    const texto = await res.text();
    let json;
    try { json = JSON.parse(texto); } catch { throw new Error(`La carpeta de Drive devolvió algo inesperado (${res.status}). Revisá la implementación del Apps Script.`); }
    if (!json.ok) throw new Error(`Drive: ${json.error}`);
    return json;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('La carpeta de Drive tardó demasiado en responder.');
    throw err;
  } finally {
    clearTimeout(corte);
  }
}

const listar = async () => (await pedir('listar')).semanas;
const mover = (piezaId, destino) => pedir('mover', { piezaId, destino });

/** Descarga un archivo de la carpeta a un temporal del servidor y devuelve su ruta. */
async function descargar(archivo) {
  fs.mkdirSync(TMP, { recursive: true });
  const ext = (path.extname(archivo.nombre) || '').toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
  const destino = path.join(TMP, `${randomBytes(12).toString('hex')}${ext}`);
  await pedir('compartir', { archivoId: archivo.id, abrir: true });
  try {
    const base = process.env.DRIVE_DESCARGA_BASE || 'https://drive.usercontent.google.com/download';
    const res = await fetch(`${base}?id=${encodeURIComponent(archivo.id)}&export=download&confirm=t`, { redirect: 'follow' });
    const tipo = res.headers.get('content-type') || '';
    if (!res.ok || tipo.includes('text/html')) throw new Error(`No pude descargar "${archivo.nombre}" de Drive (${res.status}).`);
    fs.writeFileSync(destino, Buffer.from(await res.arrayBuffer()));
  } finally {
    await pedir('compartir', { archivoId: archivo.id, abrir: false }).catch((e) => console.error('[publicar] no pude cerrar el link de', archivo.nombre, e.message));
  }
  return destino;
}

/** Borra temporales de más de un día. */
function limpiarTemporales() {
  if (!fs.existsSync(TMP)) return;
  const limite = Date.now() - 24 * 3600 * 1000;
  for (const f of fs.readdirSync(TMP)) {
    const p = path.join(TMP, f);
    try { if (fs.statSync(p).mtimeMs < limite) fs.unlinkSync(p); } catch {}
  }
}

module.exports = { configurado, listar, mover, descargar, limpiarTemporales, TMP };
