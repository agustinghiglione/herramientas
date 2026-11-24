const fs = require('fs');
const path = require('path');
const { Router } = require('express');
const { requireAdmin } = require('../adminAuth');
const motor = require('./motor');
const drive = require('./drive');
const meta = require('./meta');

/** API de la sección Publicaciones del panel: /api/crm/publicaciones (con sesión). */
const router = Router();
router.use(requireAdmin);
const envolver = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) { res.status(err.status || 400).json({ error: err.message || 'Error' }); }
};

router.get('/', envolver(async (req, res) => {
  const r = await motor.listar({ forzar: req.query.forzar === '1' });
  res.json({
    ...r,
    estado: {
      drive: drive.configurado(),
      meta: meta.configurado(),
      discord: Boolean(process.env.DISCORD_WEBHOOK_URL),
      ultimaRevision: motor.ultima(),
      ventanaHoras: Number(process.env.PUBLICAR_VENTANA_HORAS) || 6,
    },
  });
}));

router.get('/estado-meta', envolver(async (_req, res) => res.json(await meta.estado())));

router.post('/revisar', envolver(async (_req, res) => res.json(await motor.ciclo())));

router.post('/:id/publicar', envolver(async (req, res) => {
  const { piezas } = await motor.listar({ forzar: true });
  const p = piezas.find((x) => x.id === req.params.id);
  if (!p) throw Object.assign(new Error('No encontré esa pieza en la carpeta de contenido.'), { status: 404 });
  if (p.carpeta !== 'aprobado') throw new Error('Solo se publican piezas que están en la carpeta "aprobado".');
  if (p.estado === 'publicado' || p.estado === 'publicando') throw new Error('Esa pieza ya está publicada o publicándose.');
  res.json(await motor.publicar(p, { manual: true }));
}));

/** Archivos temporales que Meta descarga para publicar (nombres al azar, se borran a las 24 h). */
const medios = Router();
medios.get('/media-publicar/:nombre', (req, res) => {
  if (!/^[a-f0-9]{24}(-ig)?\.(jpe?g|png|webp|mp4|mov)$/i.test(req.params.nombre)) return res.status(404).end();
  const p = path.join(drive.TMP, req.params.nombre);
  if (!fs.existsSync(p)) return res.status(404).end();
  res.sendFile(p);
});

module.exports = { publicacionesRouter: router, mediosPublicar: medios };
