import { FaqList } from "../components/FaqList";
import { CREW_FAQ, SUPPORT_EMAIL, TREASURER_FAQ } from "../lib/faq";
import { usePageTitle } from "../lib/route";
import { useStore } from "../lib/store";

// Help and FAQ (James, 2026-12-14). Everyone sees the crew questions; treasurers and active
// co-treasurers also get their own section, listed first because it's what they'll look for.
export function Help() {
  const { isTreasurer } = useStore();
  usePageTitle("Help and FAQ");
  const sections = isTreasurer ? [TREASURER_FAQ, ...CREW_FAQ] : CREW_FAQ;
  return (
    <div className="stack">
      <h1>Help and FAQ</h1>
      {sections.map((s) => (
        <section key={s.title} aria-label={s.title}>
          <h2 className="eyebrow" style={{ margin: "0 0 4px" }}>{s.title}</h2>
          <FaqList items={s.items} />
        </section>
      ))}
      <p className="small" style={{ marginTop: 8 }}>
        Still stuck? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
    </div>
  );
}
