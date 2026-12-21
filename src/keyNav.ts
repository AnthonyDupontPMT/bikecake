// Navigation sans souris : flèches pour passer d'un bouton à l'autre (au plus proche dans la direction),
// Entrée pour valider, Échap pour revenir. Marche au clavier, avec BikeControl en mode clavier, et avec les
// flèches et boutons A / B / Y du Zwift Click v2 (traduits en touches par useSensors).
//
// En sortie : les flèches ↑ / ↓ restent au tableau de bord (consigne, vitesses) tant qu'on n'est pas entré dans
// le menu ; A ou Y ouvrent le menu, ← / → (ou A) y entrent, B le referme. Ailleurs, les flèches déplacent le focus.

export type Dir = 'left' | 'right' | 'up' | 'down';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function visible(el: Element): boolean {
  const h = el as HTMLElement;
  if (h.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  const c = (h as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
  if (c && !c.call(h, { visibilityProperty: true, opacityProperty: false })) return false;
  const r = h.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/** Zone où naviguer : la fenêtre modale du dessus, sinon le menu de la sortie (ouvert), sinon toute la page. */
export function navScope(doc: Document = document): ParentNode {
  const dialogs = [...doc.querySelectorAll('[aria-modal="true"]')].filter(visible);
  if (dialogs.length) return dialogs[dialogs.length - 1];
  const panel = doc.querySelector('.ride-panel:not([hidden])');
  if (panel && inRide(doc)) return panel;
  return doc;
}

export const inRide = (doc: Document = document) => doc.documentElement.classList.contains('in-ride');

export function candidates(scope: ParentNode): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
}

interface Box { left: number; right: number; top: number; bottom: number }

/** Le plus proche dans la direction : distance le long de l'axe, plus trois fois le décalage de travers. */
export function pick(from: Box, dir: Dir, boxes: Box[]): number {
  let best = -1;
  let bestScore = Infinity;
  const cx = (from.left + from.right) / 2;
  const cy = (from.top + from.bottom) / 2;
  boxes.forEach((b, i) => {
    const bx = (b.left + b.right) / 2;
    const by = (b.top + b.bottom) / 2;
    let along: number;
    let across: number;
    if (dir === 'right' || dir === 'left') {
      along = dir === 'right' ? b.left - from.right : from.left - b.right;
      if ((dir === 'right' ? bx - cx : cx - bx) <= 2) return;
      across = Math.max(0, b.top - from.bottom, from.top - b.bottom);
    } else {
      along = dir === 'down' ? b.top - from.bottom : from.top - b.bottom;
      if ((dir === 'down' ? by - cy : cy - by) <= 2) return;
      across = Math.max(0, b.left - from.right, from.left - b.right);
    }
    const score = Math.max(0, along) + 3 * across + 0.01 * Math.hypot(bx - cx, by - cy);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

function show(el: HTMLElement) {
  document.documentElement.classList.add('kbd-nav');
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function move(dir: Dir): boolean {
  const scope = navScope();
  const list = candidates(scope);
  if (!list.length) return false;
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || cur === document.body || !list.includes(cur)) {
    // premier appui : le premier bouton visible à l'écran (ou le premier tout court)
    const onScreen = list.find((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight;
    });
    show(onScreen ?? list[0]);
    return true;
  }
  const others = list.filter((el) => el !== cur);
  const i = pick(cur.getBoundingClientRect(), dir, others.map((el) => el.getBoundingClientRect()));
  if (i >= 0) show(others[i]);
  return true;
}

/** Retour : le bouton « Retour » / « Fermer » visible le plus proche (fenêtre du dessus d'abord). */
function back(): boolean {
  const scope = navScope();
  const btn = candidates(scope).find((el) => {
    const label = `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''}`.trim();
    return /^(‹\s*)?(Retour|Fermer|Annuler|Plus tard)\b/i.test(label) || /^‹/.test(label);
  });
  if (!btn) return false;
  btn.click();
  return true;
}

const editable = (el: Element | null) => !!el && (el as HTMLElement).closest('input, textarea, select, [contenteditable="true"]') !== null;

function onKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const target = e.target as HTMLElement | null;
  const dirs: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  const dir = dirs[e.key];
  const dialog = document.querySelector('[aria-modal="true"]');
  const panel = document.querySelector('.ride-panel:not([hidden])');
  const rideMenuClosed = inRide() && !panel && !dialog;
  // en sortie, tant que le focus n'est pas dans le menu, ↑ / ↓ restent au tableau de bord (consigne, vitesses)
  const onDash = inRide() && !dialog && !(panel && panel.contains(document.activeElement));

  if (dir) {
    if (onDash && (rideMenuClosed || dir === 'up' || dir === 'down')) return;
    if (editable(target)) {
      const t = target as HTMLInputElement;
      // dans un champ, ← / → déplacent le curseur ; ↑ / ↓ changent un nombre, une liste ou un curseur
      if (dir === 'left' || dir === 'right') return;
      if (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || ['number', 'range'].includes(t.type)) return;
    }
    if (move(dir)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    return;
  }
  // Les touches qui suivent ne servent qu'aux boutons du Click (événements simulés) ; au vrai clavier,
  // Entrée et Échap gardent leur comportement normal.
  if (e.isTrusted) return;
  if (e.key === 'Enter') {
    const a = document.activeElement as HTMLElement | null;
    if (a && a !== document.body && visible(a) && a.matches(FOCUSABLE)) {
      e.preventDefault();
      if (a instanceof HTMLInputElement && (a.type === 'checkbox' || a.type === 'radio')) a.click();
      else if (editable(a)) a.blur();
      else a.click();
      return;
    }
    if (rideMenuClosed) toggleRideMenu();
    else move('right');
    return;
  }
  if (e.key === 'Escape') {
    // en sortie, Échap ouvre / ferme le menu (géré par l'app) ; ailleurs, on cherche un « Retour »
    if (inRide() && !dialog) return;
    if (back()) e.preventDefault();
    return;
  }
  if (e.key === 'm') {
    if (inRide() && !dialog) toggleRideMenu();
    else {
      const nav = document.querySelector<HTMLElement>('.navbar [aria-current="page"]') ?? document.querySelector<HTMLElement>('.navbar button');
      if (nav && visible(nav)) show(nav);
    }
  }
}

function toggleRideMenu() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

export function installKeyNav() {
  window.addEventListener('keydown', onKey, true);
  // à la souris ou au doigt, l'anneau de focus disparaît
  window.addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd-nav'), true);
}
