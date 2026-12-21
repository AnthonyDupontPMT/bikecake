import { describe, expect, it } from 'vitest';
import { BUILT_IN, expand, stressScore, targetAt, targetWatts, totalDuration, type Workout } from './model';
import { WorkoutPlayer, bestAverage, ftpFromRamp } from './player';
import { parseZwo, ZwoError } from './zwo';

const W: Workout = {
  id: 't', name: 'T',
  blocks: [
    { type: 'ramp', durationS: 100, fromPct: 50, toPct: 100 },
    { type: 'intervals', repeat: 2, onS: 30, onPct: 120, offS: 20, offPct: 50 },
    { type: 'free', durationS: 10 },
  ],
};

describe('Modèle d’entraînement', () => {
  it('déplie les intervalles et calcule la durée', () => {
    const s = expand(W);
    expect(s.map((x) => x.label)).toEqual(['Montée', 'Effort 1/2', 'Récup 1/2', 'Effort 2/2', 'Récup 2/2', 'Roue libre']);
    expect(totalDuration(W)).toBe(210);
  });
  it('donne la cible à chaque instant, rampes comprises', () => {
    const s = expand(W);
    expect(targetAt(s, 0)).toBe(50);
    expect(targetAt(s, 50)).toBe(75);
    expect(targetAt(s, 110)).toBe(120);
    expect(targetAt(s, 135)).toBe(50);
    expect(targetAt(s, 205)).toBeNull(); // roue libre
    expect(targetAt(s, 999)).toBeNull();
  });
  it('convertit en watts (FTP, intensité, arrondi à 5 W)', () => {
    const s = expand(W);
    expect(targetWatts(W, s, 110, 250)).toBe(300);
    expect(targetWatts(W, s, 110, 250, 0.9)).toBe(270);
    expect(targetWatts(W, s, 33, 237)! % 5).toBe(0);
  });
  it('a une bibliothèque cohérente', () => {
    for (const w of BUILT_IN) {
      expect(totalDuration(w)).toBeGreaterThan(600);
      expect(new Set(BUILT_IN.map((x) => x.id)).size).toBe(BUILT_IN.length);
    }
    expect(stressScore(BUILT_IN.find((w) => w.id === 'pain-perdu')!)).toBe(13); // 30 min à 50 %
    // séances courtes : deux de 20 min, deux de 30 min
    for (const [id, m] of [['chouquette', 20], ['macaron', 20], ['cannele', 30], ['financier', 30]] as const)
      expect(totalDuration(BUILT_IN.find((w) => w.id === id)!)).toBe(m * 60);
  });
});

describe('Lecteur', () => {
  it('avance, se met en pause, saute un bloc et se termine', () => {
    const p = new WorkoutPlayer(W, 200);
    p.tick(50, 150);
    expect(p.targetW).toBe(150); // 75 % de 200
    expect(p.powerLog).toHaveLength(50);
    p.pause();
    p.tick(30, 150);
    expect(p.elapsedS).toBe(50);
    p.resume();
    p.skip();
    expect(p.step!.label).toBe('Effort 1/2');
    expect(p.targetW).toBe(240);
    p.setIntensity(1.05);
    expect(p.targetW).toBe(250); // 252 arrondi à 5
    p.tick(500, 200);
    expect(p.state).toBe('done');
    expect(p.targetW).toBeNull();
  });
  it('borne l’intensité entre 50 et 150 %', () => {
    const p = new WorkoutPlayer(W, 200);
    p.setIntensity(3);
    expect(p.intensity).toBe(1.5);
  });
});

describe('Test FTP', () => {
  it('meilleure minute et FTP = 75 %', () => {
    const log = [...Array(120).fill(150), ...Array(60).fill(320), ...Array(30).fill(100)];
    expect(bestAverage(log, 60)).toBe(320);
    expect(ftpFromRamp(log)).toBe(240);
    expect(bestAverage([1, 2], 60)).toBe(0);
  });
  it('la rampe monte de 20 W par minute dès 100 W', () => {
    const ramp = BUILT_IN.find((w) => w.ftpTest)!;
    const s = expand(ramp);
    expect(targetWatts(ramp, s, 5 * 60 + 30, 999)).toBe(100);
    expect(targetWatts(ramp, s, 5 * 60 + 90, 999)).toBe(120);
    expect(targetWatts(ramp, s, 5 * 60 + 10 * 60 + 5, 999)).toBe(300);
  });
});

const ZWO = `<?xml version="1.0"?>
<workout_file>
  <author>Moi</author>
  <name>Sweet &amp; Spicy</name>
  <description>Test d'import</description>
  <sportType>bike</sportType>
  <tags/>
  <workout>
    <Warmup Duration="600" PowerLow="0.25" PowerHigh="0.75" pace="0"/>
    <SteadyState Duration="300" Power="0.88">
      <textevent timeoffset="10" message="Allez !"/>
    </SteadyState>
    <IntervalsT Repeat="4" OnDuration="60" OffDuration="120" OnPower="1.2" OffPower="0.5"/>
    <FreeRide Duration="120" FlatRoad="1"/>
    <Cooldown Duration="300" PowerLow="0.7" PowerHigh="0.4"/>
  </workout>
</workout_file>`;

describe('Import .zwo', () => {
  it('lit les blocs courants', () => {
    const w = parseZwo(ZWO, 'x');
    expect(w.name).toBe('Sweet & Spicy');
    expect(w.description).toBe("Test d'import");
    expect(w.blocks).toEqual([
      { type: 'ramp', durationS: 600, fromPct: 25, toPct: 75 },
      { type: 'steady', durationS: 300, pct: 88 },
      { type: 'intervals', repeat: 4, onS: 60, onPct: 120, offS: 120, offPct: 50 },
      { type: 'free', durationS: 120 },
      { type: 'ramp', durationS: 300, fromPct: 70, toPct: 40 },
    ]);
    expect(totalDuration(w)).toBe(600 + 300 + 4 * 180 + 120 + 300);
  });
  it('refuse ce qui n’est pas un .zwo, ou un bloc illisible', () => {
    expect(() => parseZwo('<gpx></gpx>')).toThrow(ZwoError);
    expect(() => parseZwo('<workout_file><workout><SteadyState Duration="abc" Power="0.5"/></workout></workout_file>')).toThrow(/illisible/);
    expect(() => parseZwo('<workout_file><workout><Mystery Duration="60"/></workout></workout_file>')).toThrow(/Mystery/);
  });
});
