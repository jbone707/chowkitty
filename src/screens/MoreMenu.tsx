import { ChevronIcon } from "../components/icons";
import { yearOf } from "../lib/format";
import { href, usePageTitle, type Route } from "../lib/route";
import { useStore } from "../lib/store";

// Everything that isn't the shift itself lives here, one tap away.
export function MoreMenu() {
  const { today, isTreasurer, seesKitty } = useStore();
  usePageTitle("More");
  const links: { route: Route; label: string; show: boolean }[] = [
    // Treasurers have all of this on Balance now (James, 2026-12-13). Crew still see it if allowed.
    { route: "kitty", label: "Kitty", show: seesKitty && !isTreasurer },

    { route: "wrap-up", label: `${yearOf(today)} Wrap-Up`, show: true },
    { route: "settings", label: "Settings", show: isTreasurer },
    // Preview-only: view as someone else, switch sample station (James, 2026-12-13).
    { route: "crew", label: "Preview tools", show: true },
  ];
  return (
    <div className="stack">
      <h1>More</h1>
      <div>
        {links.filter((l) => l.show).map((l, i) => (
          <a key={l.route} className="quiet-link" href={href(l.route)} style={{ borderTop: i === 0 ? "1px solid var(--line)" : undefined, borderBottom: "1px solid var(--line)" }}>
            <span>{l.label}</span>
            <ChevronIcon />
          </a>
        ))}
      </div>
    </div>
  );
}
