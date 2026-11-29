import { Component } from "react";
import type { ReactNode } from "react";

export class RoomLoadBoundary extends Component<{ children: ReactNode; returnToMeetings?: boolean }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert">
          <p>No pudimos cargar el encuentro. Revisa tu conexión y recarga la página.{this.props.returnToMeetings && " Después podrás volver a entrar desde Encuentros."}</p>
          <button className="button secondary" onClick={() => {
            if (this.props.returnToMeetings) {
              const url = new URL(window.location.href);
              url.hash = "discover";
              window.history.replaceState(window.history.state, "", url);
            }
            window.location.reload();
          }}>
            Recargar página
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
