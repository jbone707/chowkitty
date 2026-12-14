import type { Faq } from "../lib/faq";

/** Questions that open with a tap, one answer at a time on screen (James: no cluttered screens). */
export function FaqList({ items }: { items: Faq[] }) {
  return (
    <div className="faq">
      {items.map((f) => (
        <details key={f.q}>
          <summary>
            <span>{f.q}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </summary>
          <p>{f.a}</p>
        </details>
      ))}
    </div>
  );
}
