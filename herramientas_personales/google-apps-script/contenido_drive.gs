/**
 * Carpeta de contenido semanal en Drive → publicación automática (panel de Herramientas).
 *
 * Corre en la cuenta consultoraprismadigital@gmail.com, dueña de la carpeta de contenido.
 * El servidor de herramientas le pide, con una clave compartida:
 *   - listar: las semanas cercanas y sus piezas (en revisión, aprobadas y publicadas);
 *   - compartir: abrir un archivo por link unos minutos, para descargarlo, y volver a cerrarlo;
 *   - mover: pasar una pieza a "publicado" cuando ya salió.
 *
 * Cómo se ordena la carpeta (ver también el README del repo):
 *   Contenido/
 *     2026-11-30 semana/                 ← una carpeta por semana, empieza con la fecha del lunes
 *       2026-12-01 19.00 reel cuotas/    ← una carpeta por pieza: FECHA HORA TIPO tema
 *         01.mp4 (o 01.jpg, 02.jpg… para carruseles)
 *         texto.txt                      ← descripción de Instagram (obligatoria)
 *         facebook.txt                   ← descripción de Facebook (opcional; si falta, usa texto.txt)
 *         redes.txt                      ← opcional: "instagram" o "facebook" si va a una sola red
 *       aprobado/                        ← la socia mueve acá las piezas que aprueba
 *       publicado/                       ← el servidor mueve acá lo que ya salió
 *   TIPO: reel, post, carrusel o historia. HORA: 19.00 o 1900 (Windows no acepta ":").
 *
 * Instalación (una sola vez), con la sesión de consultoraprismadigital@gmail.com:
 * 1. script.google.com → Proyecto nuevo → pegá este archivo.
 * 2. Configuración del proyecto → Zona horaria (GMT-03:00) Buenos Aires.
 * 3. Propiedades de la secuencia de comandos:
 *      CLAVE        una clave larga (la misma que CONTENIDO_SCRIPT_CLAVE del servidor)
 *      CARPETA_ID   el ID de la carpeta "Contenido" (lo que sigue a /folders/ en el link)
 * 4. Implementar → Nueva implementación → Aplicación web · Ejecutar como: Yo · Acceso: Cualquiera.
 *    Aceptá los permisos de Drive.
 * 5. La URL /exec va en CONTENIDO_SCRIPT_URL del .env.local del servidor.
 */

var DIAS_ATRAS = 14;    // semanas que se listan hacia atrás
var DIAS_ADELANTE = 35; // y hacia adelante

function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents || '{}');
    var props = PropertiesService.getScriptProperties();
    if (!props.getProperty('CLAVE') || p.clave !== props.getProperty('CLAVE')) return json_({ ok: false, error: 'Clave inválida o sin configurar.' });
    var raiz = DriveApp.getFolderById(props.getProperty('CARPETA_ID'));
    if (p.accion === 'listar') return json_({ ok: true, semanas: listar_(raiz) });
    if (p.accion === 'compartir') return json_(compartir_(raiz, p.archivoId, p.abrir));
    if (p.accion === 'mover') return json_(mover_(raiz, p.piezaId, p.destino));
    return json_({ ok: false, error: 'Acción desconocida: ' + p.accion });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() { return json_({ ok: true, mensaje: 'Contenido Prisma activo. El panel usa POST.' }); }

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function fechaDe_(nombre) {
  var m = String(nombre).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function listar_(raiz) {
  var hoy = new Date(), desde = new Date(hoy.getTime() - DIAS_ATRAS * 864e5), hasta = new Date(hoy.getTime() + DIAS_ADELANTE * 864e5);
  var semanas = [], it = raiz.getFolders();
  while (it.hasNext()) {
    var s = it.next(), f = fechaDe_(s.getName());
    if (!f || f < desde || f > hasta) continue;
    var piezas = [];
    piezasDe_(s, 'revision', piezas);
    var sub = s.getFolders();
    while (sub.hasNext()) {
      var c = sub.next(), n = c.getName().toLowerCase().trim();
      if (n === 'aprobado' || n === 'aprobados') piezasDe_(c, 'aprobado', piezas);
      if (n === 'publicado' || n === 'publicados') piezasDe_(c, 'publicado', piezas);
    }
    semanas.push({ id: s.getId(), nombre: s.getName(), url: s.getUrl(), piezas: piezas });
  }
  return semanas;
}

function piezasDe_(carpeta, estado, salida) {
  var it = carpeta.getFolders();
  while (it.hasNext()) {
    var p = it.next();
    if (!fechaDe_(p.getName())) continue; // "aprobado", "publicado" y otras carpetas sueltas
    var archivos = [], textos = {}, fs = p.getFiles();
    while (fs.hasNext()) {
      var a = fs.next(), nombre = a.getName(), bajo = nombre.toLowerCase();
      if (/^(texto|facebook|redes)\.txt$/.test(bajo)) { textos[bajo.replace('.txt', '')] = a.getBlob().getDataAsString('UTF-8').slice(0, 5000); continue; }
      archivos.push({ id: a.getId(), nombre: nombre, mime: a.getMimeType(), tamano: a.getSize() });
    }
    archivos.sort(function (x, y) { return x.nombre < y.nombre ? -1 : 1; });
    salida.push({ id: p.getId(), nombre: p.getName(), url: p.getUrl(), carpeta: estado, archivos: archivos, textos: textos });
  }
}

/** Abre (o cierra) el link de un archivo, solo si está dentro de la carpeta de contenido. */
function compartir_(raiz, archivoId, abrir) {
  var a = DriveApp.getFileById(archivoId);
  if (!dentroDe_(a, raiz.getId())) return { ok: false, error: 'El archivo no está en la carpeta de contenido.' };
  a.setSharing(abrir ? DriveApp.Access.ANYONE_WITH_LINK : DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
  return { ok: true };
}

function dentroDe_(item, raizId) {
  var padres = item.getParents(), vueltas = 0;
  while (padres.hasNext() && vueltas < 6) {
    var p = padres.next();
    if (p.getId() === raizId) return true;
    padres = p.getParents(); vueltas++;
  }
  return false;
}

/** Mueve la pieza a la subcarpeta "publicado" (o "aprobado") de su semana. */
function mover_(raiz, piezaId, destino) {
  if (['publicado', 'aprobado'].indexOf(destino) === -1) return { ok: false, error: 'Destino inválido.' };
  var pieza = DriveApp.getFolderById(piezaId);
  if (!dentroDe_(pieza, raiz.getId())) return { ok: false, error: 'La pieza no está en la carpeta de contenido.' };
  var padre = pieza.getParents().next();
  var semana = fechaDe_(padre.getName()) ? padre : padre.getParents().next();
  var it = semana.getFoldersByName(destino);
  var dest = it.hasNext() ? it.next() : semana.createFolder(destino);
  pieza.moveTo(dest);
  return { ok: true };
}
