import { useState } from "react";
import { ChevronIcon } from "../components/icons";
import { yearOf } from "../lib/format";
import { href, usePageTitle, type Route } from "../lib/route";
import { useStore } from "../lib/store";
import { useAccount } from "../lib/account";
import { LegalLinks } from "../components/LegalLinks";

// Everything that isn't the shift itself lives here, one tap away.
export function MoreMenu() {
  const { today, isTreasurer, seesKitty } = useStore();
  const account = useAccount();
  const [confirmOut, setConfirmOut] = useState(false);
  usePageTitle("More");
  const links: { route: Route; label: string; show: boolean }[] = [
    // Treasurers have all of this on Balance now (James, 2026-12-13). Crew still see it if allowed.
    { route: "kitty", label: "Kitty", show: seesKitty && !isTreasurer },

    { route: "wrap-up", label: `${yearOf(today)} Wrap-Up`, show: true },
    { route: "payapps", label: "How You Get Paid and Reminders", show: true },
    { route: "settings", label: "Settings", show: isTreasurer },
    // Preview-only: view as someone else, switch sample station (James, 2026-12-13).
    // Only on the sample stations: a shared shift is the real thing.
    { route: "crew", label: "Preview tools", show: account.sample },
    { route: "help", label: "Help and FAQ", show: true },
    { route: "account", label: account.sample ? "Sign in to your shift" : "Your account", show: account.ready },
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
      {account.ready && !account.sample && account.email && (
        <div className="stack" style={{ gap: 8, marginTop: 24 }}>
          {confirmOut ? (
            <>
              <div className="small">Sign out of {account.email} on this phone? Your shift stays saved. Other phones stay signed in.</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn" onClick={() => void account.signOut()}>Sign out</button>
                <button type="button" className="btn ghost" onClick={() => setConfirmOut(false)}>Stay signed in</button>
              </div>
            </>
          ) : (
            <button type="button" className="btn ghost" onClick={() => setConfirmOut(true)}>Sign out</button>
          )}
        </div>
      )}
      <footer style={{ marginTop: 24 }}>
        <LegalLinks />
      </footer>
    </div>
  );
}
