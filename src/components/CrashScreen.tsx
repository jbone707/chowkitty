import { Component, type ReactNode } from "react";
import { clearSaved } from "../lib/store";
import { reportError } from "../lib/usage";

/**
 * If anything throws while drawing the app, show a way out instead of a white
 * screen (2026-12-13: an old save blanked the preview on James's phone).
 */
export class CrashScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    reportError("Crash screen: " + ((error as { message?: string } | null)?.message ?? String(error)));
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ padding: 24, fontFamily: "Inter, system-ui, sans-serif", maxWidth: 420, margin: "0 auto" }}>
        <h1 style={{ fontSize: 24 }}>Something Went Wrong</h1>
        <p>Chowkitty couldn't open the data saved on this phone. Starting fresh puts the sample crew back. Anything you entered in this preview will be cleared.</p>
        <button type="button" onClick={() => { clearSaved(); location.hash = ""; location.reload(); }}
          style={{ minHeight: 48, width: "100%", border: "none", borderRadius: 14, background: "#B3261E", color: "#fff", fontSize: 16, fontWeight: 700 }}>
          Start fresh
        </button>
      </div>
    );
  }
}
