import { describe, expect, it, vi } from 'vitest';
import { codeMail, mailConfigured, sendCode } from './mail';

describe('courriel du code de connexion', () => {
  it('désactivé sans clé ni expéditeur', async () => {
    expect(mailConfigured({})).toBe(false);
    expect(mailConfigured({ RESEND_API_KEY: 'k' })).toBe(false);
    expect(await sendCode({}, 'a@b.ca', '123456', vi.fn())).toBe(false);
  });
  it('envoie à Resend : clé dans l’en-tête, destinataire, code lisible', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }));
    const ok = await sendCode({ RESEND_API_KEY: 're_test', MAIL_FROM: 'BikeCake <connexion@exemple.ca>' }, 'lea@exemple.ca', '042137', f as unknown as typeof fetch);
    expect(ok).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test');
    const body = JSON.parse(String(init.body));
    expect(body.to).toEqual(['lea@exemple.ca']);
    expect(body.from).toBe('BikeCake <connexion@exemple.ca>');
    expect(body.subject).toContain('042 137');
    expect(body.text).toContain('042 137');
  });
  it('refus ou panne du service : false', async () => {
    expect(await sendCode({ RESEND_API_KEY: 'k', MAIL_FROM: 'x' }, 'a@b.ca', '123456', (async () => new Response('', { status: 403 })) as unknown as typeof fetch)).toBe(false);
    expect(await sendCode({ RESEND_API_KEY: 'k', MAIL_FROM: 'x' }, 'a@b.ca', '123456', (async () => { throw new Error('réseau'); }) as unknown as typeof fetch)).toBe(false);
  });
  it('le courriel ne contient que le code (pas de contenu fourni par l’utilisateur)', () => {
    const m = codeMail('987654');
    expect(m.html).toContain('987 654');
    expect(m.html).not.toMatch(/<script/i);
  });
});
