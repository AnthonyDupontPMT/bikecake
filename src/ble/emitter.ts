/** Mini émetteur d'événements typé. */
export class Emitter<E> {
  private listeners: { [K in keyof E]?: Set<(v: E[K]) => void> } = {};

  on<K extends keyof E>(ev: K, cb: (v: E[K]) => void): () => void {
    const set = (this.listeners[ev] ??= new Set());
    set.add(cb);
    return () => set.delete(cb);
  }

  protected emit<K extends keyof E>(ev: K, v: E[K]): void {
    this.listeners[ev]?.forEach((cb) => cb(v));
  }
}
