import webpush from 'web-push';

/**
 * Envia uma notificação push para todos os celulares inscritos.
 * As inscrições vêm do segredo PUSH_SUBSCRIPTIONS (o "código do celular"
 * copiado no app). Pode ser um objeto ou uma lista de objetos.
 */
export async function sendPush(messages) {
  if (!messages.length) return { sent: 0 };
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SUBSCRIPTIONS } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !PUSH_SUBSCRIPTIONS) {
    console.log('ℹ️  Notificações não configuradas (faltam segredos). Mensagens que seriam enviadas:');
    for (const m of messages) console.log(`   • ${m.title} — ${m.body}`);
    return { sent: 0, skipped: true };
  }

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://github.com/', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  let subs;
  try {
    subs = JSON.parse(PUSH_SUBSCRIPTIONS);
  } catch {
    throw new Error('PUSH_SUBSCRIPTIONS não é um JSON válido. Copie de novo o código no app.');
  }
  subs = Array.isArray(subs) ? subs : [subs];

  let sent = 0;
  for (const sub of subs) {
    for (const msg of messages) {
      try {
        await webpush.sendNotification(sub, JSON.stringify(msg), { TTL: 60 * 60 * 12, urgency: 'high' });
        sent++;
      } catch (err) {
        const gone = err.statusCode === 404 || err.statusCode === 410;
        console.error(
          gone
            ? '⚠️  Um celular cancelou a inscrição. Gere um novo código no app e atualize o segredo.'
            : `⚠️  Falha ao enviar push (${err.statusCode ?? ''}): ${err.body || err.message}`,
        );
      }
    }
  }
  console.log(`📲 ${sent} notificação(ões) enviada(s).`);
  return { sent };
}
