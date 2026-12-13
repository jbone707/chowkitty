import { useEffect, useState, type ReactElement } from "react";
import { CrewIcon, HomeIcon, SettleIcon } from "./components/icons";
import { href, useRoute, type Route } from "./lib/route";
import { useStore } from "./lib/store";
import { Home } from "./screens/Home";
import { AddReceipt } from "./screens/AddReceipt";
import { CloseOut } from "./screens/CloseOut";
import { CookPick } from "./screens/CookPick";
import { RollCall } from "./screens/RollCall";
import { MoreMenu } from "./screens/MoreMenu";
import { Settings } from "./screens/Settings";
import { SettleUp } from "./screens/SettleUp";
import { Kitty } from "./screens/Kitty";
import { Crew } from "./screens/Crew";
import { WrapUp } from "./screens/WrapUp";

const TABS: { route: Route; label: string; icon: () => ReactElement; also?: Route[] }[] = [
  { route: "home", label: "This Shift", icon: HomeIcon, also: ["here", "cook", "receipt", "close"] },
  { route: "settle", label: "Settle Up", icon: SettleIcon },
  { route: "more", label: "More", icon: CrewIcon, also: ["kitty", "crew", "settings", "wrap-up"] },
];

export function App() {
  const route = useRoute();
  const { shift } = useStore();
  // Lives here, above the screens, so it survives the screen change after a save.
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div className="app">
      <header className="top">
        <a href={href("home")} className="brand" style={{ color: "inherit", textDecoration: "none" }}>
          <img src="./logo.svg" alt="" />
          Chowkitty
        </a>
        <div className="pill">{shift.station} · {shift.name}</div>
      </header>
      <main>
        {toast && route === "home" && <div role="status" className="toast" style={{ marginBottom: 14 }}>{toast}</div>}
        {route === "home" && <Home />}
        {route === "here" && <RollCall />}
        {route === "cook" && <CookPick />}
        {route === "close" && <CloseOut onSaved={setToast} />}
        {route === "more" && <MoreMenu />}
        {route === "settings" && <Settings />}
        {route === "receipt" && <AddReceipt onSaved={setToast} />}
        {route === "settle" && <SettleUp />}
        {route === "kitty" && <Kitty />}
        {route === "crew" && <Crew />}
        {route === "wrap-up" && <WrapUp />}
      </main>
      <nav className="nav" aria-label="Main" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
        {TABS.map((t) => {
          const on = route === t.route || (t.also ?? []).includes(route);
          return (
            <a key={t.route} href={href(t.route)} aria-current={on ? "page" : undefined}>
              <t.icon />
              {t.label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
