// Envoi du code de connexion par courriel, via Resend (https://resend.com, offre gratuite).
// À poser dans Cloudflare (Worker → Settings → Variables and Secrets), jamais dans le dépôt :
//   RESEND_API_KEY (secret)  : clé API Resend
//   MAIL_FROM      (variable) : expéditeur sur un domaine vérifié chez Resend, ex. « BikeCake <connexion@mondomaine.ca> »
// Sans ces deux valeurs, les comptes restent désactivés (l'app n'affiche pas la connexion).

export interface MailEnv {
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
}

export const mailConfigured = (env: MailEnv) => Boolean(env?.RESEND_API_KEY && env?.MAIL_FROM);

export function codeMail(code: string) {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${spaced} : ton code BikeCake`,
    text: `Ton code de connexion BikeCake : ${spaced}\n\nIl est valable 10 minutes. Si tu n'as rien demandé, ignore ce message.`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px;color:#1d2129">
<p style="font-size:15px">Ton code de connexion <b>BikeCake</b> :</p>
<p style="font-size:34px;font-weight:800;letter-spacing:6px;margin:12px 0;color:#e0336a">${spaced}</p>
<p style="font-size:13px;color:#6b7280">Il est valable 10 minutes. Si tu n'as rien demandé, ignore ce message.</p></div>`,
  };
}

/** Envoie le code ; renvoie false si le service d'envoi refuse ou ne répond pas. */
export async function sendCode(env: MailEnv, to: string, code: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!mailConfigured(env)) return false;
  const m = codeMail(code);
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: m.subject, text: m.text, html: m.html }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
