import { encodeFit, fitFileName } from './fit';
import type { Ride } from './recorder';

/**
 * Remet le fichier FIT à l'utilisateur : feuille de partage si le navigateur sait
 * partager un fichier (iPad), sinon téléchargement classique.
 */
export async function saveFitFile(ride: Ride): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const name = fitFileName(ride);
  const bytes = encodeFit(ride);
  const file = new File([bytes], name, { type: 'application/octet-stream' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file], title: ride.name });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      // Partage refusé : on tente le téléchargement.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}
