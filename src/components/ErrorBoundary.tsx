import { Component, type ReactNode } from 'react';

/** Si un bloc plante, le reste de l'app continue (et la sortie en cours reste sauvegardée). */
export class ErrorBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(`[${this.props.name}]`, error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="card crashed" role="alert">
        <strong>« {this.props.name} » a rencontré un problème.</strong>
        <p className="muted small">{this.state.error.message}. Le reste de l’app fonctionne, et la sortie en cours est sauvegardée toutes les 10 s.</p>
        <div className="row">
          <button className="btn small" onClick={() => this.setState({ error: null })}>Réessayer</button>
          <button className="btn small ghost" onClick={() => location.reload()}>Recharger la page</button>
        </div>
      </section>
    );
  }
}
