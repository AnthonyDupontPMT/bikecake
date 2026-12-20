// Annonces avant l'arrivée d'une course : dernier tour, dernier kilomètre, 500 m, 200 m.

export interface AlertState {
  raceId: string | null;
  fired: Set<string>;
}

export function newAlertState(): AlertState {
  return { raceId: null, fired: new Set() };
}

/** Renvoie l'annonce à afficher quand on franchit un seuil (une seule fois par course), sinon null. */
export function raceAlert(st: AlertState, raceId: string, laps: number, distanceM: number, lapM: number, d: number): string | null {
  if (st.raceId !== raceId) {
    st.raceId = raceId;
    st.fired = new Set();
    // Seuils déjà dépassés au départ (reprise) : pas d'annonce en retard
    const left0 = distanceM - d;
    for (const k of ['last-lap', '1000', '500', '200']) if (passed(k, left0, laps, lapM)) st.fired.add(k);
  }
  const left = distanceM - d;
  if (left <= 0) return null;
  for (const k of ['200', '500', '1000', 'last-lap']) {
    if (st.fired.has(k) || !passed(k, left, laps, lapM)) continue;
    // Plusieurs seuils franchis d'un coup : on n'annonce que le plus proche de l'arrivée
    for (const j of ['last-lap', '1000', '500', '200']) if (passed(j, left, laps, lapM)) st.fired.add(j);
    return TEXT[k];
  }
  return null;
}

const TEXT: Record<string, string> = {
  'last-lap': 'Dernier tour !',
  1000: 'Dernier kilomètre',
  500: 'Plus que 500 m',
  200: '200 m · sprint !',
};

function passed(k: string, left: number, laps: number, lapM: number): boolean {
  if (k === 'last-lap') return laps > 1 && left <= lapM && left > 1000;
  const m = Number(k);
  // Une course plus courte que le seuil n'annonce pas « dernier kilomètre » dès le départ
  return left <= m;
}
