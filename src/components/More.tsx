import { useId, useState, type ReactNode } from "react";

/** A "show more" toggle: detail stays a tap away instead of on the screen. */
export function More({ label, hideLabel, children }: { label: string; hideLabel?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button type="button" className="more-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>{open && hideLabel ? hideLabel : label}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : undefined }}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && <div id={id} style={{ marginTop: 10 }}>{children}</div>}
    </div>
  );
}
