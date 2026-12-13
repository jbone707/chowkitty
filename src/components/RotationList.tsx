import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { moveTo } from "../lib/tour";

/**
 * A list you can reorder by dragging the handle (mouse or finger) or with the
 * arrow keys on the handle. Calls onMove when a drag ends.
 */
export function RotationList<T extends string>({ items, label, onMove, row }: {
  items: T[];
  label: (id: T) => string;
  onMove: (next: T[]) => void;
  row: (id: T, index: number) => ReactNode;
}) {
  const [order, setOrder] = useState<T[] | null>(null);
  const drag = useRef<{ id: T; startY: number; rowH: number } | null>(null);
  const [dy, setDy] = useState(0);
  const list = order ?? items;

  function down(e: PointerEvent<HTMLButtonElement>, id: T) {
    const rowEl = e.currentTarget.closest("[data-row]") as HTMLElement | null;
    drag.current = { id, startY: e.clientY, rowH: rowEl?.offsetHeight ?? 56 };
    setOrder(items.slice());
    setDy(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || !order) return;
    let delta = e.clientY - d.startY;
    const from = order.indexOf(d.id);
    const steps = Math.trunc(delta / d.rowH);
    if (steps !== 0) {
      const to = Math.max(0, Math.min(order.length - 1, from + steps));
      if (to !== from) {
        setOrder(moveTo(order, from, to));
        d.startY += (to - from) * d.rowH;
        delta = e.clientY - d.startY;
      }
    }
    setDy(delta);
  }
  function up() {
    if (order && drag.current) onMove(order);
    drag.current = null;
    setOrder(null);
    setDy(0);
  }
  function key(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const to = i + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= items.length) return;
    onMove(moveTo(items, i, to));
  }

  return (
    <ol className="list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {list.map((id, i) => {
        const dragging = drag.current?.id === id && order;
        return (
          <li key={id} data-row style={{
            display: "flex", alignItems: "center", gap: 4, borderBottom: "1px solid var(--line-soft)", background: "var(--card)",
            position: "relative", zIndex: dragging ? 2 : 0, transform: dragging ? `translateY(${dy}px)` : undefined,
            boxShadow: dragging ? "0 6px 18px rgba(0,0,0,.15)" : undefined,
          }}>
            <button type="button" aria-label={`Move ${label(id)}. Use the arrow keys, or drag.`}
              onPointerDown={(e) => down(e, id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => key(e, i)}
              style={{ width: 44, minHeight: 52, border: "none", background: "none", cursor: "grab", touchAction: "none", color: "var(--muted)", fontSize: 20, flexShrink: 0 }}>
              {"≡"}
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>{row(id, i)}</div>
          </li>
        );
      })}
    </ol>
  );
}
