import { useEffect, useState, type ReactElement } from "react";
import { CrewIcon, HomeIcon, KittyIcon, SettleIcon } from "./components/icons";
import { href, useRoute, type Route } from "./lib/route";
import { useStore } from "./lib/store";
import { Home } from "./screens/Home";
import { AddReceipt } from "./screens/AddReceipt";
import { LogMeal } from "./screens/LogMeal";
import { SettleUp } from "./screens/SettleUp";
import { Kitty } from "./screens/Kitty";
import { Crew } from "./screens/Crew";
import { WrapUp } from "./screens/WrapUp";

const TABS: { route: Route; label: string; icon: () => ReactElement; also?: Route[] }[] = [
  { route: "home", label: "Shift", icon: HomeIcon, also: ["log", "receipt", "wrap-up"] },
  { route: "settle", label: "Settle Up", icon: SettleIcon },
  { route: "kitty", label: "Kitty", icon: KittyIcon },
  { route: "crew", label: "Crew", icon: CrewIcon },
];

export function App() {
  const route = useRoute();
  const { shift, seesKitty } = useStore();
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
        {route === "log" && <LogMeal onSaved={setToast} />}
        {route === "receipt" && <AddReceipt onSaved={setToast} />}
        {route === "settle" && <SettleUp />}
        {route === "kitty" && <Kitty />}
        {route === "crew" && <Crew />}
        {route === "wrap-up" && <WrapUp />}
      </main>
      <nav className="nav" aria-label="Main" style={{ gridTemplateColumns: `repeat(${seesKitty ? 4 : 3}, minmax(0, 1fr))` }}>
        {TABS.filter((t) => t.route !== "kitty" || seesKitty).map((t) => {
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
