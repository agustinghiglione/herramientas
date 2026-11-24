// ================= Publicaciones (Drive → Instagram y Facebook) =================
// Usa api(), toast(), esc() y $() de crm.html.

const PUB_CSS = `
.pub-estado{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:12.5px;color:var(--ink-faint);margin:-8px 0 16px}
.pub-estado .ok{color:var(--ok)}.pub-estado .no{color:var(--gold)}.pub-estado .mal{color:var(--error)}
.pub-hoy{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:18px}
.pub-hoy div{background:var(--card);border:1px solid var(--border-soft);border-radius:14px;padding:12px 14px}
.pub-hoy b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.pub-hoy span{font-size:12px;color:var(--ink-faint)}
.pub-semana{margin-bottom:18px}
.pub-semana h3{display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:14px}
.pub-semana h3 a{font-size:12px;font-weight:500;color:var(--primary)}
.pub-fila{display:grid;grid-template-columns:118px 92px minmax(0,1fr) auto;gap:12px;align-items:center;padding:10px 12px;border-top:1px solid var(--border-soft)}
.pub-fila:first-of-type{border-top:0}
.pub-cuando{font-variant-numeric:tabular-nums;font-size:13px}.pub-cuando small{display:block;color:var(--ink-faint);font-size:11.5px}
.pub-tema{min-width:0}.pub-tema b{display:block;font-size:13.5px;overflow-wrap:anywhere}.pub-tema small{display:block;color:var(--ink-faint);font-size:12px;overflow-wrap:anywhere}
.pub-tema .err{color:var(--error)}
.pub-acc{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.chip-e{display:inline-block;font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:999px;white-space:nowrap;background:var(--card-2);color:var(--ink-soft)}
.chip-e.revision{color:var(--ink-soft)}
.chip-e.programado{color:var(--primary);background:var(--primary-glow)}
.chip-e.pendiente,.chip-e.publicando{color:var(--gold);background:color-mix(in srgb,var(--gold) 14%,transparent)}
.chip-e.publicado{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}
.chip-e.error,.chip-e.incompleto,.chip-e.vencido{color:var(--error);background:color-mix(in srgb,var(--error) 14%,transparent)}
.pub-tipo{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-faint)}
@media (max-width:760px){.pub-fila{grid-template-columns:1fr 1fr}.pub-tema{grid-column:1/-1}.pub-acc{grid-column:1/-1;justify-content:flex-start}}
`;
(function () { const s = document.createElement('style'); s.textContent = PUB_CSS; document.head.appendChild(s); })();

const PUB_ESTADOS = {
  revision: 'En revisión', programado: 'Aprobado', pendiente: 'Por publicar', publicando: 'Publicando…',
  publicado: 'Publicado', error: 'Error', vencido: 'Venció la hora', incompleto: 'Incompleto',
};
const PUB_DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
let PUB = null;

function pubFecha(iso) {
  const d = new Date(iso);
  const f = d.toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit' });
  const dia = PUB_DIAS[new Date(d.toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires' })).getDay()];
  const h = d.toLocaleTimeString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false });
  return { dia: `${dia} ${f}`, hora: h, clave: d.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }) };
}

async function vistaPublicaciones(main, forzar) {
  if (!PUB || forzar) {
    main.innerHTML = '<div class="card vacio">Leyendo la carpeta de contenido de Drive…</div>';
    try { PUB = await api('/publicaciones' + (forzar ? '?forzar=1' : '')); }
    catch (e) { main.innerHTML = `<div class="barra"><div><h1>Publicaciones</h1></div></div><div class="card" style="color:var(--error)">${esc(e.message)}</div>`; return; }
  }
  const { piezas, estado: est } = PUB;
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  const deHoy = piezas.filter((p) => p.info && pubFecha(p.info.cuando).clave === hoy);
  const cuenta = (lista, e) => lista.filter((p) => p.estado === e).length;
  const semanas = [...new Set(piezas.map((p) => p.semana))];

  const fila = (p) => {
    const f = p.info ? pubFecha(p.info.cuando) : null;
    const r = p.registro || {};
    const chip = p.estado === 'programado' && f ? `Sale ${f.hora}` : PUB_ESTADOS[p.estado] || p.estado;
    const links = [r.instagram?.url && `<a href="${esc(r.instagram.url)}" target="_blank" rel="noopener">Instagram</a>`, r.facebook?.url && `<a href="${esc(r.facebook.url)}" target="_blank" rel="noopener">Facebook</a>`].filter(Boolean).join(' · ');
    const redes = [p.redes?.instagram && 'IG', p.redes?.facebook && 'FB'].filter(Boolean).join(' + ');
    const puede = p.carpeta === 'aprobado' && !['publicado', 'publicando', 'incompleto'].includes(p.estado);
    return `<div class="pub-fila">
      <div class="pub-cuando">${f ? `${esc(f.dia)}<small>${esc(f.hora)} h</small>` : '—'}</div>
      <div><span class="chip-e ${esc(p.estado)}">${esc(chip)}</span></div>
      <div class="pub-tema"><span class="pub-tipo">${esc(p.info?.tipo || '?')} · ${esc(redes)}</span><b>${esc(p.info?.tema || p.nombre)}</b>
        ${p.problema ? `<small class="err">${esc(p.problema)}</small>` : ''}
        ${p.estado === 'error' && r.error ? `<small class="err">${esc(r.error)}</small>` : ''}
        ${p.estado === 'vencido' ? `<small class="err">Pasaron más de ${est.ventanaHoras} h de la hora prevista: no se publica sola.</small>` : ''}
        ${links ? `<small>${links}</small>` : ''}</div>
      <div class="pub-acc"><a class="btn chico" href="${esc(p.url)}" target="_blank" rel="noopener">Drive</a>
        ${puede ? `<button class="btn chico ${p.estado === 'error' || p.estado === 'vencido' || p.estado === 'pendiente' ? 'primario' : ''}" data-pub="${esc(p.id)}">${p.estado === 'error' ? 'Reintentar' : 'Publicar ahora'}</button>` : ''}</div>
    </div>`;
  };

  main.innerHTML = `
  <div class="barra"><div><h1>Publicaciones</h1><div class="sub">De la carpeta de contenido en Drive a Instagram y Facebook</div></div><div class="espacio"></div>
    <button class="btn" id="pub-leer">Actualizar desde Drive</button>
    <button class="btn primario" id="pub-ciclo">Revisar y publicar lo pendiente</button></div>
  <div class="pub-estado">
    <span>Drive: ${est.drive ? (PUB.error ? `<b class="mal">${esc(PUB.error)}</b>` : '<b class="ok">conectado</b>') : '<b class="no">falta CONTENIDO_SCRIPT_URL</b>'}</span>
    <span>Meta: ${est.meta ? '<b class="ok">configurado</b>' : '<b class="no">falta el token de la página</b>'}</span>
    <span>Avisos Discord: ${est.discord ? '<b class="ok">activos</b>' : '<b class="no">sin webhook</b>'}</span>
    <span>Última revisión automática: ${est.ultimaRevision ? esc(new Date(est.ultimaRevision).toLocaleString('es-AR')) : 'todavía ninguna'}</span>
  </div>
  <div class="pub-hoy">
    <div><b>${deHoy.length}</b><span>para hoy</span></div>
    <div><b>${cuenta(deHoy, 'publicado')}</b><span>publicadas hoy</span></div>
    <div><b>${cuenta(deHoy, 'programado') + cuenta(deHoy, 'pendiente')}</b><span>aprobadas por salir</span></div>
    <div><b>${cuenta(deHoy, 'revision')}</b><span>sin aprobar</span></div>
    <div><b>${piezas.filter((p) => ['error', 'vencido', 'incompleto'].includes(p.estado)).length}</b><span>con problemas</span></div>
  </div>
  ${semanas.length ? semanas.map((s) => {
    const ps = piezas.filter((p) => p.semana === s);
    return `<div class="pub-semana"><h3>${esc(s)} <a href="${esc(ps[0].semanaUrl)}" target="_blank" rel="noopener">abrir en Drive</a></h3><div class="card" style="padding:4px 8px">${ps.map(fila).join('')}</div></div>`;
  }).join('') : '<div class="card vacio">No hay semanas en la carpeta de contenido para estas fechas. Creá una carpeta "AAAA-MM-DD semana" con las piezas adentro.</div>'}`;

  $('#pub-leer').onclick = () => vistaPublicaciones(main, true);
  $('#pub-ciclo').onclick = async (ev) => {
    ev.target.disabled = true;
    try { const r = await api('/publicaciones/revisar', { method: 'POST' }); toast(r.omitido ? 'Falta configurar Drive o Meta.' : r.error ? r.error : `Publicadas: ${r.publicadas.filter((x) => x.ok).length} · con error: ${r.publicadas.filter((x) => !x.ok).length}`, Boolean(r.error)); }
    catch (e) { toast(e.message, true); }
    vistaPublicaciones(main, true);
  };
  main.querySelectorAll('[data-pub]').forEach((b) => b.onclick = async () => {
    const p = piezas.find((x) => x.id === b.dataset.pub);
    if (!confirm(`¿Publicar ahora "${p.info?.tema || p.nombre}" en ${[p.redes.instagram && 'Instagram', p.redes.facebook && 'Facebook'].filter(Boolean).join(' y ')}?`)) return;
    b.disabled = true; b.textContent = 'Publicando…';
    try { await api(`/publicaciones/${encodeURIComponent(p.id)}/publicar`, { method: 'POST' }); toast('Publicado'); }
    catch (e) { toast(e.message, true); }
    vistaPublicaciones(main, true);
  });
}
