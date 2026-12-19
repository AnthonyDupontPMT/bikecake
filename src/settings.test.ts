import { describe, expect, it } from 'vitest';
import { clearAll, exportBackup, importBackup } from './settings';

class MemStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}

describe('Sauvegarde', () => {
  it('exporte et restaure seulement les données BikeCake', () => {
    const a = new MemStorage();
    a.setItem('bikecake.ftp.v1', '250');
    a.setItem('bikecake.rides.v1', JSON.stringify([{ id: 'r1' }]));
    a.setItem('bikecake.quality.v1', 'low'); // texte brut, pas du JSON
    a.setItem('autre.site', 'x');
    const backup = exportBackup(a);
    expect(Object.keys(backup.data).sort()).toEqual(['bikecake.ftp.v1', 'bikecake.quality.v1', 'bikecake.rides.v1']);
    const b = new MemStorage();
    b.setItem('bikecake.ftp.v1', '180');
    b.setItem('bikecake.vieux', '1');
    b.setItem('autre.site', 'garde');
    expect(importBackup(JSON.stringify(backup), b)).toBe(3);
    expect(b.getItem('bikecake.quality.v1')).toBe('low');
    expect(b.getItem('bikecake.ftp.v1')).toBe('250');
    expect(b.getItem('bikecake.vieux')).toBeNull();
    expect(b.getItem('autre.site')).toBe('garde');
  });
  it('refuse un fichier qui n’est pas une sauvegarde, sans rien effacer', () => {
    const s = new MemStorage();
    s.setItem('bikecake.ftp.v1', '250');
    expect(() => importBackup('{"hello":1}', s)).toThrow(/pas une sauvegarde/);
    expect(() => importBackup(JSON.stringify({ app: 'BikeCake', version: 1, data: { 'bikecake.x': { pas: 'du texte' } } }), s)).toThrow(/abîmée/);
    expect(s.getItem('bikecake.ftp.v1')).toBe('250');
  });
  it('efface tout BikeCake', () => {
    const s = new MemStorage();
    s.setItem('bikecake.a', '1');
    s.setItem('autre', '1');
    clearAll(s);
    expect(s.length).toBe(1);
  });
});
