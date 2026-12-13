import { useEffect, useState } from "react";
import { back } from "../lib/route";

/**
 * Swipe in from the left edge to go back a page. The phone's own back swipe
 * may not reach a page shown inside another app (like the Claude app's
 * preview), so the app does it itself. Starts only within 24px of the edge, so
 * it never fights the rotation list's drag handles.
 */
export function EdgeSwipe({ enabled }: { enabled: boolean }) {
  const [pull, setPull] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number } | null = null;
    let dx = 0;
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      start = t.clientX <= 24 ? { x: t.clientX, y: t.clientY } : null;
      dx = 0;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      dx = t.clientX - start.x;
      if (Math.abs(t.clientY - start.y) > 60) { start = null; setPull(0); return; }
      setPull(Math.max(0, Math.min(dx, 120)));
    };
    const up = () => {
      if (start && dx > 80) back();
      start = null;
      setPull(0);
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, [enabled]);
  if (!pull) return null;
  return (
    <div aria-hidden="true" style={{
      position: "fixed", left: 0, top: "50%", transform: `translate(${pull / 2 - 22}px, -50%)`, zIndex: 50,
      width: 44, height: 44, borderRadius: 22, background: pull > 80 ? "var(--red)" : "var(--ink)", color: "#fff",
      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, opacity: Math.min(1, pull / 60),
    }}>
      {"‹"}
    </div>
  );
}
