import { useCallback, useState } from 'react';
import { ROUTES, type Route } from '../ride/route';
import { parseGpx } from '../ride/gpx';

const LIB = 'bikecake.routes.v1';
const SEL = 'bikecake.route.selected.v1';

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

/** Routes d'origine + routes GPX importées, et la route choisie. */
export function useRoutes() {
  const [imported, setImported] = useState<Route[]>(() => load<Route[]>(LIB, []));
  const all = [...ROUTES, ...imported];
  const [selectedId, setSelectedId] = useState<string>(() => load<string>(SEL, 'fraisier'));
  const selected = all.find((r) => r.id === selectedId) ?? ROUTES[0];

  const select = useCallback((id: string) => {
    setSelectedId(id);
    save(SEL, id);
  }, []);

  const importGpx = useCallback(async (file: File): Promise<Route> => {
    const route = parseGpx(await file.text());
    const list = [route, ...imported];
    if (!save(LIB, list)) throw new Error('mémoire du navigateur pleine : supprimez une route importée');
    setImported(list);
    return route;
  }, [imported]);

  const remove = useCallback((id: string) => {
    const list = imported.filter((r) => r.id !== id);
    setImported(list);
    save(LIB, list);
    if (selectedId === id) select('fraisier');
  }, [imported, selectedId, select]);

  return { all, selected, select, importGpx, remove };
}
