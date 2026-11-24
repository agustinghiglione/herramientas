const fs = require('fs');

/**
 * Publicación en Instagram y en la página de Facebook con la API oficial de Meta (Graph API).
 * Configuración en .env.local (ver README · "Publicación automática"):
 *   META_PAGE_TOKEN  token de la página (de larga duración o de un usuario del sistema)
 *   META_PAGE_ID     ID de la página de Facebook de Consultora Prisma
 *   META_IG_USER_ID  ID de la cuenta de Instagram profesional conectada a esa página
 *   GRAPH_VERSION    versión de la API (por defecto v25.0)
 */
const V = () => process.env.GRAPH_VERSION || 'v25.0';
const GRAPH = () => (process.env.META_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/$/, '');
const RUPLOAD = () => (process.env.META_RUPLOAD_BASE || 'https://rupload.facebook.com').replace(/\/$/, '');
const TOKEN = () => process.env.META_PAGE_TOKEN;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

function configurado() {
  return Boolean(process.env.META_PAGE_TOKEN && process.env.META_PAGE_ID && process.env.META_IG_USER_ID);
}

async function graph(metodo, ruta, params = {}) {
  const url = new URL(`${GRAPH()}/${V()}/${ruta.replace(/^\//, '')}`);
  const cuerpo = new URLSearchParams({ ...params, access_token: TOKEN() });
  let res;
  if (metodo === 'GET') { cuerpo.forEach((v, k) => url.searchParams.set(k, v)); res = await fetch(url); }
  else res = await fetch(url, { method: metodo, body: cuerpo });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error || {};
    throw new Error(`Meta (${res.status}): ${e.error_user_msg || e.message || 'error'}${e.code ? ` [código ${e.code}]` : ''}`);
  }
  return json;
}

// ---------------- Instagram ----------------
async function igContenedor(params) {
  const r = await graph('POST', `${process.env.META_IG_USER_ID}/media`, params);
  return r.id;
}

/** Espera a que Instagram procese el contenedor (videos tardan; imágenes suelen ser inmediatas). */
async function igEsperar(id, { maxMs = 10 * 60 * 1000, cadaMs = Number(process.env.META_ESPERA_MS) || 10000 } = {}) {
  const fin = Date.now() + maxMs;
  for (;;) {
    const r = await graph('GET', id, { fields: 'status_code,status' });
    if (r.status_code === 'FINISHED') return;
    if (['ERROR', 'EXPIRED'].includes(r.status_code)) throw new Error(`Instagram no pudo procesar el archivo (${r.status_code}${r.status ? `: ${r.status}` : ''}).`);
    if (Date.now() > fin) throw new Error('Instagram tardó más de 10 minutos en procesar el video.');
    await espera(cadaMs);
  }
}

async function igPublicarContenedor(id) {
  const r = await graph('POST', `${process.env.META_IG_USER_ID}/media_publish`, { creation_id: id });
  let permalink = '';
  try { permalink = (await graph('GET', r.id, { fields: 'permalink' })).permalink || ''; } catch {}
  return { id: r.id, url: permalink };
}

/** pieza: { tipo, texto, imagenes: [url], video: url } (URLs públicas) */
async function publicarInstagram(p) {
  if (p.tipo === 'reel') {
    const id = await igContenedor({ media_type: 'REELS', video_url: p.video, caption: p.texto, share_to_feed: 'true' });
    await igEsperar(id);
    return igPublicarContenedor(id);
  }
  if (p.tipo === 'historia') {
    const id = await igContenedor(p.video ? { media_type: 'STORIES', video_url: p.video } : { media_type: 'STORIES', image_url: p.imagenes[0] });
    await igEsperar(id);
    return igPublicarContenedor(id);
  }
  if (p.imagenes.length === 1) {
    const id = await igContenedor({ image_url: p.imagenes[0], caption: p.texto });
    await igEsperar(id);
    return igPublicarContenedor(id);
  }
  const hijos = [];
  for (const img of p.imagenes.slice(0, 10)) hijos.push(await igContenedor({ image_url: img, is_carousel_item: 'true' }));
  for (const h of hijos) await igEsperar(h);
  const id = await igContenedor({ media_type: 'CAROUSEL', children: hijos.join(','), caption: p.texto });
  await igEsperar(id);
  return igPublicarContenedor(id);
}

// ---------------- Facebook (página) ----------------
async function fbSubirVideo(endpoint, rutaLocal) {
  const pagina = process.env.META_PAGE_ID;
  const inicio = await graph('POST', `${pagina}/${endpoint}`, { upload_phase: 'start' });
  const tam = fs.statSync(rutaLocal).size;
  const res = await fetch(`${RUPLOAD()}/video-upload/${V()}/${inicio.video_id}`, {
    method: 'POST',
    headers: { Authorization: `OAuth ${TOKEN()}`, offset: '0', file_size: String(tam), 'Content-Type': 'application/octet-stream' },
    body: fs.readFileSync(rutaLocal),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(`Facebook no aceptó el video (${res.status}${json.error ? `: ${json.error.message}` : ''}).`);
  return inicio.video_id;
}

/** pieza: { tipo, texto, imagenes: [url], video: url, videoLocal: ruta } */
async function publicarFacebook(p) {
  const pagina = process.env.META_PAGE_ID;
  if (p.tipo === 'reel') {
    const videoId = await fbSubirVideo('video_reels', p.videoLocal);
    await graph('POST', `${pagina}/video_reels`, { video_id: videoId, upload_phase: 'finish', video_state: 'PUBLISHED', description: p.texto });
    return { id: videoId, url: `https://www.facebook.com/reel/${videoId}` };
  }
  if (p.tipo === 'historia') {
    if (p.videoLocal) {
      const videoId = await fbSubirVideo('video_stories', p.videoLocal);
      const r = await graph('POST', `${pagina}/video_stories`, { video_id: videoId, upload_phase: 'finish' });
      return { id: r.post_id || videoId, url: '' };
    }
    const foto = await graph('POST', `${pagina}/photos`, { url: p.imagenes[0], published: 'false' });
    const r = await graph('POST', `${pagina}/photo_stories`, { photo_id: foto.id });
    return { id: r.post_id || foto.id, url: '' };
  }
  if (p.imagenes.length === 1) {
    const r = await graph('POST', `${pagina}/photos`, { url: p.imagenes[0], message: p.texto });
    const id = r.post_id || r.id;
    return { id, url: `https://www.facebook.com/${id}` };
  }
  const ids = [];
  for (const img of p.imagenes.slice(0, 10)) ids.push((await graph('POST', `${pagina}/photos`, { url: img, published: 'false' })).id);
  const params = { message: p.texto };
  ids.forEach((id, i) => { params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }); });
  const r = await graph('POST', `${pagina}/feed`, params);
  return { id: r.id, url: `https://www.facebook.com/${r.id}` };
}

async function estado() {
  if (!configurado()) return { configurado: false };
  try {
    const r = await graph('GET', process.env.META_IG_USER_ID, { fields: 'username' });
    return { configurado: true, ok: true, cuenta: r.username || '' };
  } catch (err) { return { configurado: true, ok: false, error: err.message }; }
}

module.exports = { configurado, publicarInstagram, publicarFacebook, estado };
