// Encodeur FIT minimal (protocole FIT public de Garmin) pour une activité vélo virtuelle.
// Vérifié dans fit.test.ts en relisant les fichiers avec le SDK officiel.

import { PAUSE_GAP_S, summarize, type Ride } from './recorder';

const FIT_EPOCH_S = 631065600; // 1989-12-31T00:00:00Z
const fitTime = (ms: number) => Math.round(ms / 1000) - FIT_EPOCH_S;

// Types de base FIT : [code, taille, valeur invalide]
const ENUM = [0x00, 1, 0xff] as const;
const UINT8 = [0x02, 1, 0xff] as const;
const UINT16 = [0x84, 2, 0xffff] as const;
const UINT32 = [0x86, 4, 0xffffffff] as const;
const UINT32Z = [0x8c, 4, 0] as const;
type Base = readonly [number, number, number];
type Field = [num: number, base: Base];

const MESG = { fileId: 0, session: 18, lap: 19, record: 20, event: 21, deviceInfo: 23, activity: 34 } as const;

// Énumérations FIT utilisées
const SPORT_CYCLING = 2;
const SUB_SPORT_VIRTUAL = 58;
const EVENT = { timer: 0, session: 8, lap: 9, activity: 26 };
const EVENT_TYPE = { start: 0, stop: 1, stopAll: 4 };

const crcTable = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export function fitCrc(bytes: Uint8Array, start = 0, end = bytes.length, crc = 0): number {
  for (let i = start; i < end; i++) {
    const b = bytes[i];
    let tmp = crcTable[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ crcTable[b & 0xf];
    tmp = crcTable[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ crcTable[(b >> 4) & 0xf];
  }
  return crc;
}

class Writer {
  private buf: number[] = [];
  private defined = new Map<number, string>();
  private nextLocal = 0;
  private localOf = new Map<string, number>();

  /** Écrit un message ; définit (ou redéfinit) son type local au besoin. */
  mesg(global: number, fields: Field[], values: (number | undefined)[]): void {
    const sig = `${global}:${fields.map((f) => f[0]).join(',')}`;
    let local = this.localOf.get(sig);
    if (local === undefined) {
      local = this.nextLocal++ % 16;
      for (const [k, v] of this.localOf) if (v === local) this.localOf.delete(k);
      this.localOf.set(sig, local);
    }
    if (this.defined.get(local) !== sig) {
      this.defined.set(local, sig);
      this.buf.push(0x40 | local, 0, 0, global & 0xff, global >> 8, fields.length);
      for (const [num, base] of fields) this.buf.push(num, base[1], base[0]);
    }
    this.buf.push(local);
    fields.forEach(([, base], i) => {
      const v = values[i];
      const raw = v === undefined || !Number.isFinite(v) ? base[2] : Math.max(0, Math.min(base[2] === 0 ? 0xffffffff : base[2] - 1, Math.round(v)));
      for (let k = 0; k < base[1]; k++) this.buf.push((raw / 2 ** (8 * k)) & 0xff);
    });
  }

  bytes(): Uint8Array<ArrayBuffer> {
    const data = Uint8Array.from(this.buf);
    const out = new Uint8Array(14 + data.length + 2);
    const dv = new DataView(out.buffer);
    out[0] = 14;
    out[1] = 0x20; // protocole 2.0
    dv.setUint16(2, 2132, true); // profil 21.32
    dv.setUint32(4, data.length, true);
    out.set([0x2e, 0x46, 0x49, 0x54], 8); // ".FIT"
    dv.setUint16(12, fitCrc(out, 0, 12), true);
    out.set(data, 14);
    dv.setUint16(14 + data.length, fitCrc(out, 0, 14 + data.length), true);
    return out;
  }
}

const opt = (v: number | undefined, scale = 1) => (v === undefined ? undefined : v * scale);

/** Encode une sortie en fichier FIT « vélo virtuel » (Strava : Virtual Ride). */
export function encodeFit(ride: Ride): Uint8Array<ArrayBuffer> {
  const s = ride.samples;
  if (s.length === 0) throw new Error('sortie vide');
  const sum = summarize(ride);
  const w = new Writer();
  const t0 = fitTime(s[0].t);
  const tEnd = fitTime(s[s.length - 1].t);

  w.mesg(MESG.fileId, [[0, ENUM], [1, UINT16], [2, UINT16], [3, UINT32Z], [4, UINT32]], [4, 255, 1, (ride.startedAt / 1000) >>> 0, t0]);
  w.mesg(MESG.deviceInfo, [[253, UINT32], [0, UINT8], [2, UINT16], [4, UINT16]], [t0, 0, 255, 1]);

  const event = (t: number, type: number) => w.mesg(MESG.event, [[253, UINT32], [0, ENUM], [1, ENUM]], [t, EVENT.timer, type]);
  event(t0, EVENT_TYPE.start);

  const recFields: Field[] = [[253, UINT32], [5, UINT32], [6, UINT16], [7, UINT16], [4, UINT8], [3, UINT8], [2, UINT16]];
  s.forEach((x, i) => {
    if (i > 0 && (x.t - s[i - 1].t) / 1000 > PAUSE_GAP_S) {
      event(fitTime(s[i - 1].t), EVENT_TYPE.stopAll);
      event(fitTime(x.t), EVENT_TYPE.start);
    }
    w.mesg(MESG.record, recFields, [
      fitTime(x.t),
      x.distanceM * 100,
      x.speedMs * 1000,
      x.powerW,
      x.cadenceRpm,
      x.heartRateBpm,
      x.altitudeM === undefined ? undefined : (x.altitudeM + 500) * 5,
    ]);
  });
  event(tEnd, EVENT_TYPE.stopAll);

  const totals = [sum.elapsedS * 1000, sum.movingS * 1000, sum.distanceM * 100] as const;
  w.mesg(
    MESG.lap,
    [[253, UINT32], [2, UINT32], [7, UINT32], [8, UINT32], [9, UINT32], [0, ENUM], [1, ENUM], [19, UINT16], [20, UINT16], [15, UINT8], [16, UINT8], [25, ENUM], [39, ENUM]],
    [tEnd, t0, ...totals, EVENT.lap, EVENT_TYPE.stop, sum.avgPowerW, sum.maxPowerW, sum.avgHr, sum.maxHr, SPORT_CYCLING, SUB_SPORT_VIRTUAL],
  );
  w.mesg(
    MESG.session,
    [[253, UINT32], [2, UINT32], [7, UINT32], [8, UINT32], [9, UINT32], [0, ENUM], [1, ENUM], [5, ENUM], [6, ENUM], [25, UINT16], [26, UINT16],
      [20, UINT16], [21, UINT16], [16, UINT8], [17, UINT8], [14, UINT16], [15, UINT16], [11, UINT16], [22, UINT16], [18, UINT8]],
    [tEnd, t0, ...totals, EVENT.session, EVENT_TYPE.stop, SPORT_CYCLING, SUB_SPORT_VIRTUAL, 0, 1,
      sum.avgPowerW, sum.maxPowerW, sum.avgHr, sum.maxHr, sum.avgSpeedMs * 1000, sum.maxSpeedMs * 1000,
      // Calories ≈ travail en kJ (rendement humain ≈ 24 %).
      sum.workKj, sum.climbM, opt(sum.avgCadence)],
  );
  const tzOffsetS = -new Date(s[s.length - 1].t).getTimezoneOffset() * 60;
  w.mesg(
    MESG.activity,
    [[253, UINT32], [0, UINT32], [1, UINT16], [2, ENUM], [3, ENUM], [4, ENUM], [5, UINT32]],
    [tEnd, sum.movingS * 1000, 1, 0, EVENT.activity, EVENT_TYPE.stop, tEnd + tzOffsetS],
  );
  return w.bytes();
}

export function fitFileName(ride: Ride): string {
  const d = new Date(ride.startedAt);
  const p = (n: number) => String(n).padStart(2, '0');
  return `bikecake-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.fit`;
}
