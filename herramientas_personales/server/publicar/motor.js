const fs = require('fs');
const path = require('path');
const drive = require('./drive');
const meta = require('./meta');
const avisos = require('./avisos');

/**
 * Motor de publicación automática.
 * Cada PUBLICAR_REVISAR_MIN minutos (5 por defecto) lee la carpeta de contenido de Drive y publica
 * en Instagram y Facebook las piezas que están en "aprobado" y cuya fecha y hora ya llegaron.
 * Lo que sale bien pasa a "publicado" en Drive. El estado de cada pieza queda en
 * server/data/publicaciones.json y se ve en el panel (sección Publicaciones).
 */
const ARCHIVO = path.join(__dirname, '..', 'data', 'publicaciones.json');
const VENTANA_H = () => Number(process.env.PUBLICAR_VENTANA_HORAS) || 6;     // después de esto, ya no se publica sola
const MAX_INTENTOS = 3;
const ESPERA_REINTENTO_MS = 15 * 60 * 1000;
const TIPOS = { reel: 'reel', reels: 'reel', post: 'post', foto: 'post', carrusel: 'carrusel', carousel: 'carrusel', historia: 'historia', historias: 'historia', story: 'historia' };
const EXT_IMG = /\.(jpe?g|png|webp)$/i, EXT_VID = /\.(mp4|mov)$/i;

let estados = leer();
let cache = null; // { semanas, leidoEn, error }
let enCurso = new Set();
let ultimaRevision = null;

function leer() { try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { return {}; } }
function guardar() {
  fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true });
  const tmp = ARCHIVO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(estados, null, 1));
  fs.renameSync(tmp, ARCHIVO);
}
function actualizarEstado(id, cambios) { estados[id] = { ...(estados[id] || {}), ...cambios, actualizadoEn: new Date().toISOString() }; guardar(); return estados[id]; }

/** "2026-12-01 19.00 reel cuotas" → { fecha, hora, cuando, tipo, tema } */
function interpretarNombre(nombre) {
  const m = String(nombre).trim().match(/^(\d{4}-\d{2}-\d{2})[ _]+(\d{1,2})[.:h_-]?(\d{2})[ _]+([a-záéíóú]+)[ _-]*(.*)$/i);
  if (!m) return null;
  const tipo = TIPOS[m[4].toLowerCase()];
  if (!tipo) return null;
  const hora = `${m[2].padStart(2, '0')}:${m[3]}`;
  const cuando = new Date(`${m[1]}T${hora}:00-03:00`); // hora de Argentina
  if (isNaN(cuando)) return null;
  return { fecha: m[1], hora, cuando: cuando.toISOString(), tipo, tema: m[5].trim() };
}

function redesDe(textos) {
  const r = String(textos.redes || '').toLowerCase();
  const ig = !r || r.includes('instagram'), fb = !r || r.includes('facebook');
  return { instagram: ig, facebook: fb };
}

/** Revisa que la pieza tenga lo necesario. Devuelve un texto con el problema o ''. */
function validar(p) {
  if (!p.info) return 'El nombre de la carpeta no sigue el formato "AAAA-MM-DD HH.MM tipo tema" (tipo: reel, post, carrusel o historia).';
  const imgs = p.archivos.filter((a) => EXT_IMG.test(a.nombre)), vids = p.archivos.filter((a) => EXT_VID.test(a.nombre));
  if (p.info.tipo === 'reel' && vids.length !== 1) return 'Un reel lleva un solo video (.mp4).';
  if (p.info.tipo === 'historia' && imgs.length + vids.length !== 1) return 'Una historia lleva una sola imagen o un solo video.';
  if (p.info.tipo === 'post' && imgs.length !== 1) return 'Un post lleva una sola imagen.';
  if (p.info.tipo === 'carrusel' && (imgs.length < 2 || imgs.length > 10)) return 'Un carrusel lleva de 2 a 10 imágenes.';
  if (p.info.tipo !== 'historia' && !String(p.textos.texto || '').trim()) return 'Falta texto.txt con la descripción.';
  if (p.archivos.some((a) => a.tamano > 300 * 1024 * 1024)) return 'Hay un archivo de más de 300 MB.';
  return '';
}

function estadoVisible(p, ahora = Date.now()) {
  const e = estados[p.id] || {};
  if (p.carpeta === 'publicado') return 'publicado';
  if (p.problema) return 'incompleto';
  if (p.carpeta === 'revision') return 'revision';
  if (e.estado === 'publicado' || e.estado === 'publicando' || e.estado === 'error') return e.estado;
  const t = new Date(p.info.cuando).getTime();
  if (t > ahora) return 'programado';
  if (ahora - t > VENTANA_H() * 3600 * 1000) return 'vencido';
  return 'pendiente';
}

async function listar({ forzar = false } = {}) {
  if (forzar || !cache || Date.now() - cache.leidoEn > 60 * 1000) {
    try { cache = { semanas: await drive.listar(), leidoEn: Date.now(), error: '' }; }
    catch (err) { cache = { semanas: cache ? cache.semanas : [], leidoEn: Date.now(), error: err.message }; }
  }
  const piezas = [];
  for (const s of cache.semanas) {
    for (const p of s.piezas) {
      const pieza = { ...p, semana: s.nombre, semanaUrl: s.url, textos: p.textos || {}, info: interpretarNombre(p.nombre) };
      pieza.problema = validar(pieza);
      pieza.redes = redesDe(pieza.textos);
      pieza.estado = estadoVisible(pieza);
      pieza.registro = estados[p.id] || null;
      piezas.push(pieza);
    }
  }
  piezas.sort((a, b) => String(a.info?.cuando || a.nombre).localeCompare(String(b.info?.cuando || b.nombre)));
  return { piezas, error: cache.error, leidoEn: new Date(cache.leidoEn).toISOString() };
}

function urlPublica(rutaLocal) {
  const base = (process.env.PUBLIC_URL || 'https://herramientas.consultoraprisma.digital').replace(/\/$/, '');
  return `${base}/media-publicar/${path.basename(rutaLocal)}`;
}

/** Baja los archivos de la pieza; las imágenes se pasan a JPEG (Instagram solo acepta JPEG). */
async function prepararMedios(p) {
  const sharp = require('sharp');
  const imagenes = [], locales = [];
  let video = '', videoLocal = '';
  for (const a of p.archivos) {
    if (EXT_VID.test(a.nombre)) { videoLocal = await drive.descargar(a); locales.push(videoLocal); video = urlPublica(videoLocal); continue; }
    if (!EXT_IMG.test(a.nombre)) continue;
    const original = await drive.descargar(a);
    locales.push(original);
    const jpg = original.replace(/\.[a-z0-9]+$/i, '') + '-ig.jpg';
    await sharp(original).flatten({ background: '#faf8f5' }).jpeg({ quality: 92 }).toFile(jpg);
    locales.push(jpg);
    imagenes.push(urlPublica(jpg));
  }
  return { imagenes, video, videoLocal, locales };
}

async function publicar(p, { manual = false } = {}) {
  if (enCurso.has(p.id)) throw new Error('Esa pieza ya se está publicando.');
  if (p.problema) throw new Error(p.problema);
  if (!meta.configurado()) throw new Error('Falta configurar la API de Meta (META_PAGE_TOKEN, META_PAGE_ID y META_IG_USER_ID).');
  enCurso.add(p.id);
  const previo = estados[p.id] || {};
  const reg = actualizarEstado(p.id, { estado: 'publicando', nombre: p.nombre, inicio: new Date().toISOString(), intentos: (previo.intentos || 0) + (manual ? 0 : 1), error: '' });
  let medios;
  try {
    medios = await prepararMedios(p);
    const datos = { tipo: p.info.tipo, imagenes: medios.imagenes, video: medios.video, videoLocal: medios.videoLocal };
    const errores = [];
    if (p.redes.instagram && !(reg.instagram && reg.instagram.id)) {
      try { actualizarEstado(p.id, { instagram: await meta.publicarInstagram({ ...datos, texto: p.textos.texto || '' }) }); }
      catch (err) { errores.push(`Instagram: ${err.message}`); }
    }
    if (p.redes.facebook && !(reg.facebook && reg.facebook.id)) {
      try { actualizarEstado(p.id, { facebook: await meta.publicarFacebook({ ...datos, texto: p.textos.facebook || p.textos.texto || '' }) }); }
      catch (err) { errores.push(`Facebook: ${err.message}`); }
    }
    if (errores.length) throw new Error(errores.join(' · '));
    const fin = actualizarEstado(p.id, { estado: 'publicado', publicadoEn: new Date().toISOString(), error: '' });
    try { await drive.mover(p.id, 'publicado'); cache = null; } catch (err) { console.error('[publicar] no pude mover a publicado:', err.message); }
    const links = [fin.instagram?.url && `Instagram: ${fin.instagram.url}`, fin.facebook?.url && `Facebook: ${fin.facebook.url}`].filter(Boolean).join('\n');
    avisos.enviar(`✅ Publicado: **${p.nombre}**${links ? `\n${links}` : ''}`);
    return fin;
  } catch (err) {
    const fin = actualizarEstado(p.id, { estado: 'error', error: err.message });
    avisos.enviar(`⚠️ No se pudo publicar **${p.nombre}** (intento ${fin.intentos || 1}): ${err.message}`);
    throw err;
  } finally {
    enCurso.delete(p.id);
    // Instagram ya descargó los archivos cuando termina el procesamiento: se borran en la limpieza diaria.
  }
}

async function ciclo() {
  if (!drive.configurado() || !meta.configurado()) return { omitido: true };
  const { piezas, error } = await listar({ forzar: true });
  if (error) return { error };
  const ahora = Date.now();
  const listas = piezas.filter((p) => {
    if (p.carpeta !== 'aprobado' || p.problema || enCurso.has(p.id)) return false;
    if (p.estado === 'pendiente') return true;
    const r = estados[p.id];
    return p.estado === 'error' && r && (r.intentos || 0) < MAX_INTENTOS && ahora - new Date(r.actualizadoEn).getTime() > ESPERA_REINTENTO_MS
      && ahora - new Date(p.info.cuando).getTime() < VENTANA_H() * 3600 * 1000;
  });
  const hechas = [];
  for (const p of listas) {
    try { await publicar(p); hechas.push({ id: p.id, ok: true }); }
    catch (err) { hechas.push({ id: p.id, ok: false, error: err.message }); }
  }
  ultimaRevision = new Date().toISOString();
  drive.limpiarTemporales();
  return { revisadas: piezas.length, publicadas: hechas };
}

function iniciar() {
  // Si el servidor se reinició a mitad de una publicación, esa pieza queda como error para revisarla.
  let cambio = false;
  for (const [id, e] of Object.entries(estados)) if (e.estado === 'publicando') { estados[id] = { ...e, estado: 'error', intentos: MAX_INTENTOS, error: 'El servidor se reinició durante la publicación: revisá en Instagram y Facebook si salió antes de reintentar.' }; cambio = true; }
  if (cambio) guardar();
  if (!drive.configurado() || !meta.configurado()) {
    console.log('[publicar] publicación automática desactivada (falta la carpeta de Drive o la API de Meta).');
    return;
  }
  const min = Math.max(2, Number(process.env.PUBLICAR_REVISAR_MIN) || 5);
  setInterval(() => ciclo().catch((err) => console.error('[publicar] ciclo:', err.message)), min * 60 * 1000);
  setTimeout(() => ciclo().catch((err) => console.error('[publicar] ciclo:', err.message)), 15000);
  console.log(`[publicar] revisando la carpeta de contenido cada ${min} min.`);
}

module.exports = { listar, publicar, ciclo, iniciar, interpretarNombre, ultima: () => ultimaRevision };
