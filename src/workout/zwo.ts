// Import des fichiers d'entraînement .zwo (format XML répandu). Sans DOMParser, pour tourner partout.

import type { Block, Workout } from './model';

const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decode(m[3] ?? m[4] ?? '');
  return out;
}

const num = (a: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) {
    const v = parseFloat(a[k.toLowerCase()]);
    if (Number.isFinite(v)) return v;
  }
  return NaN;
};

/** Les puissances .zwo sont des fractions de FTP (0,75) ; certains fichiers écrivent 75. */
const pct = (v: number) => Math.round((v > 5 ? v : v * 100) * 10) / 10;

export class ZwoError extends Error {}

export function parseZwo(xml: string, id = `zwo-${Date.now()}`): Workout {
  const text = (tag: string) => {
    const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
    return m ? decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim() : undefined;
  };
  const body = xml.match(/<workout(?:\s[^>]*)?>([\s\S]*?)<\/workout>/i);
  if (!/<workout_file/i.test(xml) || !body) throw new ZwoError('ce fichier n’est pas un entraînement .zwo');
  const blocks: Block[] = [];
  const skipped = new Set<string>();
  for (const m of body[1].matchAll(/<([A-Za-z]+)(\s[^>]*?)?\s*\/?>/g)) {
    const tag = m[1].toLowerCase();
    const a = attrs(m[2] ?? '');
    const d = num(a, 'Duration');
    switch (tag) {
      case 'steadystate':
      case 'solidstate':
        blocks.push({ type: 'steady', durationS: d, pct: pct(num(a, 'Power', 'PowerLow')) });
        break;
      case 'warmup':
      case 'cooldown':
      case 'ramp':
        // Dans un .zwo, PowerLow est la puissance de départ et PowerHigh celle d'arrivée.
        blocks.push({ type: 'ramp', durationS: d, fromPct: pct(num(a, 'PowerLow', 'Power')), toPct: pct(num(a, 'PowerHigh', 'Power')) });
        break;
      case 'intervalst':
        blocks.push({
          type: 'intervals',
          repeat: Math.max(1, Math.round(num(a, 'Repeat') || 1)),
          onS: num(a, 'OnDuration'),
          onPct: pct(num(a, 'OnPower', 'PowerOnHigh', 'PowerOnLow')),
          offS: num(a, 'OffDuration'),
          offPct: pct(num(a, 'OffPower', 'PowerOffLow', 'PowerOffHigh')),
        });
        break;
      case 'freeride':
      case 'maxeffort':
        blocks.push({ type: 'free', durationS: d });
        break;
      case 'textevent':
      case 'textnotification':
        break;
      default:
        skipped.add(m[1]);
    }
  }
  const bad = blocks.find((b) =>
    b.type === 'intervals'
      ? !(b.onS > 0 && b.offS >= 0 && Number.isFinite(b.onPct) && Number.isFinite(b.offPct))
      : !(b.durationS > 0) || (b.type === 'steady' && !Number.isFinite(b.pct)) || (b.type === 'ramp' && !(Number.isFinite(b.fromPct) && Number.isFinite(b.toPct))),
  );
  if (bad) throw new ZwoError('un bloc du fichier a une durée ou une puissance illisible');
  if (!blocks.length) throw new ZwoError(skipped.size ? `blocs non pris en charge : ${[...skipped].join(', ')}` : 'aucun bloc dans ce fichier');
  return {
    id,
    name: text('name') || 'Entraînement importé',
    description: text('description'),
    blocks,
  };
}
