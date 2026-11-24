/**
 * Avisos por Discord: publicaciones hechas y errores.
 * En el canal de Discord: Editar canal → Integraciones → Webhooks → Nuevo webhook → Copiar URL,
 * y pegala en DISCORD_WEBHOOK_URL del .env.local. Si no está, los avisos solo quedan en el log.
 */
async function enviar(texto) {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) { console.log('[avisos]', texto); return; }
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: String(texto).slice(0, 1900), username: 'Prisma · Publicaciones' }) });
    if (!res.ok) console.error('[avisos] Discord respondió', res.status);
  } catch (err) { console.error('[avisos] no pude avisar por Discord:', err.message); }
}
module.exports = { enviar };
