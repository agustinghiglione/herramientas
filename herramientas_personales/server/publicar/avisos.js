/**
 * Avisos por Telegram: publicaciones hechas y errores, en el tema "📣 Prisma · IG/FB" del grupo del CRM.
 * Variables en .env.local: TELEGRAM_BOT_TOKEN, TG_CRM_CHAT, TG_HILO_PRISMA. Si faltan, solo quedan en el log.
 */
function html(t) {
  return String(t || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .split('**').map((p, i) => (i % 2 ? `<b>${p}</b>` : p)).join('');
}
async function enviar(texto) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TG_CRM_CHAT;
  if (!token || !chat) { console.log('[avisos]', texto); return; }
  const cuerpo = { chat_id: chat, text: html(texto).slice(0, 3900), parse_mode: 'HTML', disable_web_page_preview: true };
  if (process.env.TG_HILO_PRISMA) cuerpo.message_thread_id = Number(process.env.TG_HILO_PRISMA);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    });
    if (!res.ok) console.error('[avisos] Telegram respondió', res.status);
  } catch (err) { console.error('[avisos] no pude avisar por Telegram:', err.message); }
}
module.exports = { enviar };
