// ================= Clientes Prisma (negocios que podrían necesitar el estudio contable) =================
// El estudio llega en un Excel; acá se ve el análisis de cada negocio y se hace el seguimiento.
// Usa api(), modal(), cerrar(), toast(), copiar(), esc() y $() de crm.html, y las clases cm-* de clientes-maps.js.

const CP_CSS = `
.cp-barra{height:6px;border-radius:999px;background:var(--card-2);overflow:hidden;width:90px}
.cp-barra i{display:block;height:100%;border-radius:999px}
.cp-num{font-variant-numeric:tabular-nums;font-weight:700;margin-right:8px}
.cp-nivel{font-size:11.5px;font-weight:700;padding:3px 8px;border-radius:999px}
.cp-nivel.Alta{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}
.cp-nivel.Media{color:var(--gold);background:color-mix(in srgb,var(--gold) 14%,transparent)}
.cp-nivel.Baja{color:var(--ink-faint);background:var(--card-2)}
.cp-est{font-size:11.5px;font-weight:600;padding:3px 8px;border-radius:999px;background:var(--card-2);color:var(--ink-soft);white-space:nowrap}
.cp-est.Contactado{color:var(--primary);background:var(--primary-glow)}
.cp-est.Respondió,.cp-est.Reunión.agendada,.cp-est.Cliente{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}
.cp-est.No.respondió{color:var(--gold);background:color-mix(in srgb,var(--gold) 14%,transparent)}
.cp-est.Descartado{color:var(--error);background:color-mix(in srgb,var(--error) 12%,transparent)}
.cp-alerta{color:var(--gold);font-size:12px;margin-left:6px}
.cp-cab{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.cp-score{width:74px;height:74px;border-radius:50%;display:grid;place-items:center;font-size:22px;font-weight:800;flex:none}
.cp-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.cp-chips span{font-size:12px;padding:3px 9px;border-radius:999px;background:var(--card-2);color:var(--ink-soft)}
.cp-obs{white-space:pre-wrap;line-height:1.55;font-size:13.5px}
.cp-hist{margin:0;padding:0;list-style:none;font-size:12.5px;color:var(--ink-soft)}.cp-hist li{padding:4px 0;border-top:1px solid var(--border-soft)}
a.btn{text-decoration:none}
.cp-estados{display:flex;flex-wrap:wrap;gap:6px}.cp-estados button{font-size:12.5px;padding:7px 11px;border-radius:999px;border:1px solid var(--border);background:var(--card)}
.cp-estados button.on{background:var(--primary);border-color:var(--primary);color:#fff}
`;
(function () { const s = document.createElement('style'); s.textContent = CP_CSS; document.head.appendChild(s); })();

const CP = { datos: null, f: { q: '', zona: '', rubro: '', nivel: '', estado: '' } };
const CP_DIAS_SIN_RESPUESTA = 5;
const cpColor = (p) => (p >= 60 ? 'var(--ok)' : p >= 45 ? 'var(--gold)' : 'var(--ink-faint)');
const cpDias = (iso) => (iso ? Math.floor((Date.parse(CP.datos.hoy) - Date.parse(iso)) / 86400000) : null);
const cpSinRespuesta = (c) => c.estado === 'Contactado' && cpDias(c.fechaContacto) >= CP_DIAS_SIN_RESPUESTA;
const cpWhatsapp = (c) => {
  const n = String(c.telefono || '').replace(/\D/g, '');
  if (!n) return '';
  const num = n.startsWith('54') ? (n.startsWith('549') ? n : '549' + n.slice(2)) : '549' + n;
  return `https://wa.me/${num}?text=${encodeURIComponent(c.mensaje || '')}`;
};

function cpFiltrados() {
  const { q, zona, rubro, nivel, estado } = CP.f, t = q.toLowerCase();
  return CP.datos.clientes.filter((c) => (!zona || c.zona === zona) && (!rubro || c.rubro === rubro) && (!nivel || c.nivel === nivel)
    && (!estado || (estado === 'Sin respuesta' ? cpSinRespuesta(c) : c.estado === estado))
    && (!t || [c.nombre, c.rubro, c.zona, c.notas, c.observaciones].join(' ').toLowerCase().includes(t)))
    .sort((a, b) => b.puntaje - a.puntaje || a.nombre.localeCompare(b.nombre));
}

async function vistaClientesPrisma(main, forzar) {
  if (!CP.datos || forzar) {
    main.innerHTML = '<div class="card vacio">Cargando…</div>';
    CP.datos = await api('/prospectos');
  }
  const d = CP.datos;
  const rubros = [...new Set(d.clientes.map((c) => c.rubro).filter(Boolean))].sort();
  const zonas = [...new Set(d.clientes.map((c) => c.zona).filter(Boolean))].sort();
  const lista = cpFiltrados();
  const sinResp = d.clientes.filter(cpSinRespuesta).length;
  const sel = (id, todos, arr, v) => `<select id="${id}"><option value="">${todos}</option>${arr.map((x) => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
  const embudo = d.estados.filter((e) => e !== 'Descartado');

  main.innerHTML = `
  <div class="barra"><div><h1>Clientes Prisma</h1><div class="sub">Negocios de la zona que podrían necesitar el estudio contable · estudio de reseñas y seguimiento</div></div><div class="espacio"></div>
    <label class="btn primario" style="cursor:pointer">Subir Excel del estudio<input type="file" id="cp-importar" accept=".xlsx" hidden></label></div>
  ${d.ultimaImportacion ? `<div class="cm-estado"><span>Último estudio: <b>${esc(d.ultimaImportacion.archivo)}</b> · ${esc(new Date(d.ultimaImportacion.fecha).toLocaleDateString('es-AR'))}</span></div>` : ''}
  ${!d.clientes.length ? '<div class="cm-aviso">Todavía no hay negocios. Subí el Excel del estudio (pestaña <b>Clientes</b>).</div>' : ''}
  ${sinResp ? `<div class="cm-aviso">${sinResp} ${sinResp === 1 ? 'negocio contactado no respondió' : 'negocios contactados no respondieron'} en ${CP_DIAS_SIN_RESPUESTA} días o más. <button class="btn chico" id="cp-ver-sin">Ver</button></div>` : ''}
  <div class="cm-embudo">${embudo.map((e) => `<button data-cp-estado="${esc(e)}" class="${CP.f.estado === e ? 'on' : ''}"><div class="n">${d.clientes.filter((c) => c.estado === e).length}</div><div class="l">${esc(e)}</div></button>`).join('')}</div>
  <div class="cm-filtros">
    <input type="text" id="cp-q" placeholder="Buscar negocio, rubro u observación" value="${esc(CP.f.q)}">
    ${sel('cp-zona', 'Todas las zonas', zonas, CP.f.zona)}${sel('cp-rubro', 'Todos los rubros', rubros, CP.f.rubro)}${sel('cp-nivel', 'Toda necesidad', ['Alta', 'Media', 'Baja'], CP.f.nivel)}
    <span class="cuenta">${lista.length} de ${d.clientes.length}</span></div>
  <div class="card" style="padding:8px 12px"><div class="cm-envoltura"><table class="cm-tabla">
    <tr><th>Negocio</th><th>Necesidad</th><th class="ocultable">Reseñas</th><th class="ocultable">Medio</th><th>Estado</th></tr>
    ${lista.map((c) => `<tr class="cm-fila" data-cp-id="${esc(c.id)}">
      <td><div class="nom">${esc(c.nombre)}</div><div class="sub">${esc(c.rubro)} · ${esc(c.zona)}</div></td>
      <td><div style="display:flex;align-items:center"><span class="cp-num">${c.puntaje}</span><span class="cp-barra"><i style="width:${c.puntaje}%;background:${cpColor(c.puntaje)}"></i></span></div><span class="cp-nivel ${esc(c.nivel)}">${esc(c.nivel)}</span></td>
      <td class="ocultable">${c.rating ? '★ ' + esc(c.rating) + ' · ' : ''}${esc(c.resenas)}</td>
      <td class="ocultable" style="max-width:200px">${esc((c.medio || '').split(' (')[0])}</td>
      <td><span class="cp-est ${esc(c.estado)}">${esc(c.estado)}</span>${cpSinRespuesta(c) ? `<span class="cp-alerta">· ${cpDias(c.fechaContacto)} días sin respuesta</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Ningún negocio coincide con los filtros.</td></tr>'}
  </table></div></div>`;

  const re = () => vistaClientesPrisma(main);
  main.querySelectorAll('[data-cp-estado]').forEach((b) => b.onclick = () => { CP.f.estado = CP.f.estado === b.dataset.cpEstado ? '' : b.dataset.cpEstado; re(); });
  const vs = $('#cp-ver-sin'); if (vs) vs.onclick = () => { CP.f.estado = 'Sin respuesta'; re(); };
  $('#cp-q').oninput = (e) => { CP.f.q = e.target.value; clearTimeout(CP.t); CP.t = setTimeout(() => { re(); const q = $('#cp-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); };
  $('#cp-zona').onchange = (e) => { CP.f.zona = e.target.value; re(); };
  $('#cp-rubro').onchange = (e) => { CP.f.rubro = e.target.value; re(); };
  $('#cp-nivel').onchange = (e) => { CP.f.nivel = e.target.value; re(); };
  main.querySelectorAll('[data-cp-id]').forEach((tr) => tr.onclick = () => cpAbrir(tr.dataset.cpId));
  $('#cp-importar').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    let contenido;
    try { contenido = await file.arrayBuffer(); } catch { toast('No pude leer el archivo. Cerralo en Excel y probá de nuevo.', true); return; }
    const fd = new FormData(); fd.append('archivo', new Blob([contenido]), file.name);
    try { const r = await api('/prospectos/importar', { method: 'POST', body: fd }); toast(`${r.nuevos} nuevos · ${r.actualizados} actualizados`); vistaClientesPrisma(main, true); }
    catch (err) { toast(err.message, true); }
  };
}

function cpAbrir(id) {
  const c = CP.datos.clientes.find((x) => x.id === id); if (!c) return;
  const wa = cpWhatsapp(c);
  const m = modal(`
    <div class="cp-cab">
      <div class="cp-score" style="background:color-mix(in srgb,${cpColor(c.puntaje)} 16%,transparent);color:${cpColor(c.puntaje)}">${c.puntaje}</div>
      <div style="flex:1;min-width:200px"><h3 style="margin:0">${esc(c.nombre)}</h3>
        <div style="color:var(--ink-soft);font-size:13px;margin-top:4px">${esc(c.rubro)} · ${esc(c.zona)} · ${c.rating ? '★ ' + esc(c.rating) + ' · ' : ''}${esc(c.resenas)} reseñas · necesidad <span class="cp-nivel ${esc(c.nivel)}">${esc(c.nivel)}</span></div>
        ${c.senales ? `<div class="cp-chips">${c.senales.split(',').map((s) => `<span>${esc(s.trim())}</span>`).join('')}</div>` : ''}</div>
    </div>
    <div class="det"><h4>Qué suele necesitar este rubro</h4><div class="txt">${esc(c.necesidades)}</div></div>
    <div class="det"><h4>Observaciones del estudio</h4><div class="cp-obs">${esc(c.observaciones)}</div></div>
    <div class="det"><h4>Pregunta para abrir la charla</h4><div class="txt">${esc(c.gancho)}</div></div>
    <div class="det"><h4>Contacto</h4>
      <div class="cm-grid">
        <div class="campo"><label>Teléfono</label><input type="text" id="cp-tel" value="${esc(c.telefono)}"></div>
        <div class="campo"><label>Medio sugerido</label><input type="text" id="cp-medio" value="${esc(c.medio)}"></div>
        <div class="campo ancho"><label>Mensaje de contacto (podés editarlo)</label><textarea id="cp-msj" rows="6">${esc(c.mensaje)}</textarea></div>
      </div>
      <div class="acciones" style="justify-content:flex-start;margin-top:0">
        <button class="btn" id="cp-copiar">Copiar mensaje</button>
        ${wa ? `<a class="btn" id="cp-wa" href="${esc(wa)}" target="_blank" rel="noopener">Abrir en WhatsApp</a>` : ''}
        ${c.telefono ? `<a class="btn" href="tel:${esc(String(c.telefono).replace(/\s/g, ''))}">Llamar</a>` : ''}
        ${c.mapsUrl ? `<a class="btn" href="${esc(c.mapsUrl)}" target="_blank" rel="noopener">Ver en Google Maps</a>` : ''}
      </div>
      <p style="margin:6px 0 0;font-size:12px;color:var(--ink-faint)">WhatsApp se abre con el mensaje listo: lo mandás vos desde tu número. Antes, fijate que el número tenga WhatsApp.</p>
    </div>
    <div class="det"><h4>Seguimiento</h4>
      <div class="cp-estados">${CP.datos.estados.map((e) => `<button data-cp-set="${esc(e)}" class="${c.estado === e ? 'on' : ''}">${esc(e)}</button>`).join('')}</div>
      ${cpSinRespuesta(c) ? `<p class="alerta" style="margin:10px 0 0">Lo contactaste hace ${cpDias(c.fechaContacto)} días y no respondió. Podés marcarlo como "No respondió" o volver a escribirle.</p>` : ''}
      <div class="campo" style="margin-top:12px"><label>Próximo paso</label><input type="text" id="cp-prox" value="${esc(c.proximoPaso || '')}" placeholder="Ej.: llamar el jueves a la mañana"></div>
      <div class="campo"><label>Notas</label><textarea id="cp-notas" rows="3">${esc(c.notas || '')}</textarea></div>
      ${(c.historial || []).length ? `<ul class="cp-hist">${c.historial.slice().reverse().map((h) => `<li>${esc(h.fecha)} · <b>${esc(h.estado)}</b>${h.medio ? ' · ' + esc(h.medio.split(' (')[0]) : ''}</li>`).join('')}</ul>` : ''}
    </div>
    <div class="acciones"><button class="btn peligro" id="cp-borrar">Quitar</button><button class="btn" id="cp-cerrar">Cerrar</button><button class="btn primario" id="cp-guardar">Guardar</button></div>`, true);

  const datosForm = () => ({ telefono: $('#cp-tel', m).value, medio: $('#cp-medio', m).value, mensaje: $('#cp-msj', m).value, proximoPaso: $('#cp-prox', m).value, notas: $('#cp-notas', m).value });
  const guardar = async (extra = {}) => {
    const r = await api('/prospectos/' + encodeURIComponent(c.id), { method: 'PATCH', body: { ...datosForm(), ...extra } });
    Object.assign(c, r);
    return r;
  };
  $('#cp-copiar', m).onclick = () => copiar($('#cp-msj', m).value);
  const waBtn = $('#cp-wa', m);
  if (waBtn) waBtn.onclick = () => { waBtn.href = cpWhatsapp({ telefono: $('#cp-tel', m).value, mensaje: $('#cp-msj', m).value }); };
  m.querySelectorAll('[data-cp-set]').forEach((b) => b.onclick = async () => {
    try { await guardar({ estado: b.dataset.cpSet }); toast('Estado: ' + b.dataset.cpSet); cerrar(); vistaClientesPrisma($('#main')); cpAbrir(c.id); }
    catch (e) { toast(e.message, true); }
  });
  $('#cp-guardar', m).onclick = async () => { try { await guardar(); toast('Guardado'); cerrar(); vistaClientesPrisma($('#main')); } catch (e) { toast(e.message, true); } };
  $('#cp-cerrar', m).onclick = cerrar;
  $('#cp-borrar', m).onclick = async () => {
    if (!confirm(`¿Quitar ${c.nombre} de Clientes Prisma?`)) return;
    await api('/prospectos/' + encodeURIComponent(c.id), { method: 'DELETE' });
    CP.datos.clientes = CP.datos.clientes.filter((x) => x.id !== c.id);
    cerrar(); vistaClientesPrisma($('#main'));
  };
}
