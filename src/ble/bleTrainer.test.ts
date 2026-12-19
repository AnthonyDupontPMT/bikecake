import { afterEach, describe, expect, it, vi } from 'vitest';
import { BleTrainer } from './bleTrainer';
import { createFakeTrainer } from '../test/fakeFtms';
import type { LogEntry, Metrics } from './types';

afterEach(() => vi.useRealTimers());

async function connected(opts?: Parameters<typeof createFakeTrainer>[0]) {
  const fake = createFakeTrainer(opts);
  const trainer = new BleTrainer(fake.device, 'trainer');
  const logs: LogEntry[] = [];
  trainer.on('log', (l) => logs.push(l));
  await trainer.connect();
  return { fake, trainer, logs };
}

describe('BleTrainer (faux D100)', () => {
  it('se connecte, lit les capacités et prend le contrôle', async () => {
    const { fake, trainer } = await connected();
    expect(trainer.state).toBe('connected');
    expect(trainer.info).toMatchObject({ name: 'Van Rysel D100', manufacturer: 'Decathlon', model: 'D100' });
    expect(trainer.capabilities).toMatchObject({ source: 'ftms', erg: true, sim: true, resistance: true });
    expect(trainer.capabilities.powerRange).toEqual({ min: 0, max: 1000, step: 1 });
    // Demande de contrôle puis démarrage
    expect(fake.cp.writes).toEqual([[0x00], [0x07]]);
  });

  it('remonte les mesures du trainer', async () => {
    const { fake, trainer } = await connected();
    const seen: Metrics[] = [];
    trainer.on('metrics', (m) => seen.push(m));
    fake.bikeData.push([0x44, 0x00, 0xb8, 0x0b, 0xb4, 0x00, 0xfa, 0x00]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ powerW: 250, cadenceRpm: 90, speedKmh: 30 });
  });

  it('envoie ERG et pente, dans l’ordre, en attendant chaque accusé', async () => {
    const { fake, trainer } = await connected();
    const [a, b] = await Promise.all([
      trainer.setTarget({ kind: 'erg', watts: 1500 }), // bornée à 1000 W
      trainer.setTarget({ kind: 'sim', gradePct: 4 }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(fake.cp.writes.slice(2)).toEqual([
      [0x05, 0xe8, 0x03],
      [0x11, 0x00, 0x00, 0x90, 0x01, 0x28, 0x33],
    ]);
  });

  it('redemande le contrôle si le trainer l’a perdu, puis réessaie', async () => {
    const { fake, trainer } = await connected();
    fake.results[0x05] = 0x05; // contrôle non accordé
    const p = trainer.setTarget({ kind: 'erg', watts: 200 });
    setTimeout(() => (fake.results[0x05] = 0x01), 8);
    const res = await p;
    expect(res.ok).toBe(true);
    expect(fake.cp.writes.slice(2)).toEqual([[0x05, 0xc8, 0x00], [0x00], [0x05, 0xc8, 0x00]]);
  });

  it('signale un refus', async () => {
    const { fake, trainer } = await connected();
    fake.results[0x04] = 0x02;
    const res = await trainer.setTarget({ kind: 'resistance', level: 30 });
    expect(res).toEqual({ ok: false, message: 'non pris en charge' });
  });

  it('se reconnecte seul et réapplique la consigne', async () => {
    const { fake, trainer } = await connected();
    await trainer.setTarget({ kind: 'erg', watts: 180 });
    const states: string[] = [];
    trainer.on('state', (s) => states.push(s));
    vi.useFakeTimers();
    fake.server.disconnect();
    expect(trainer.state).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1500);
    expect(trainer.state).toBe('connected');
    expect(states).toEqual(['reconnecting', 'connected']);
    expect(fake.cp.writes.slice(-3)).toEqual([[0x00], [0x07], [0x05, 0xb4, 0x00]]);
  });

  it('ne se reconnecte pas après une déconnexion voulue', async () => {
    const { fake, trainer } = await connected();
    await trainer.disconnect();
    expect(trainer.state).toBe('disconnected');
    expect(fake.server.connected).toBe(false);
  });

  it('accepte un trainer qui n’accuse jamais réception', async () => {
    vi.useFakeTimers();
    const fake = createFakeTrainer({ silent: true });
    const trainer = new BleTrainer(fake.device, 'trainer');
    const done = trainer.connect();
    await vi.advanceTimersByTimeAsync(9000);
    await done;
    const res = trainer.setTarget({ kind: 'sim', gradePct: 2 });
    await vi.advanceTimersByTimeAsync(4100);
    expect(await res).toEqual({ ok: true, message: 'envoyé, sans accusé' });
  });

  it('refuse un appareil sans FTMS ni Cycling Power', async () => {
    const fake = createFakeTrainer({ withFtms: false });
    const trainer = new BleTrainer(fake.device, 'trainer');
    const states: string[] = [];
    trainer.on('state', (s) => states.push(s));
    await expect(trainer.connect()).rejects.toThrow(/ni FTMS/);
    await new Promise((r) => setTimeout(r, 1200));
    expect(states).toEqual(['connecting', 'disconnected']);
  });
});
