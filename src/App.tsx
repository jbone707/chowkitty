import { useEffect, useState, type ReactElement } from "react";
import { HomeIcon, MeIcon, MoreIcon, SettleIcon } from "./components/icons";
import { go, href, parseRoute, useRoute, type Route } from "./lib/route";
import { useStore } from "./lib/store";
import { EdgeSwipe } from "./components/EdgeSwipe";
import { Home } from "./screens/Home";
import { WhoEating } from "./screens/WhoEating";
import { ControlPanel } from "./screens/ControlPanel";
import { AddReceipt } from "./screens/AddReceipt";
import { CloseOut } from "./screens/CloseOut";
import { CookPick } from "./screens/CookPick";
import { RollCall } from "./screens/RollCall";
import { MoreMenu } from "./screens/MoreMenu";
import { Settings } from "./screens/Settings";
import { ShiftMeals } from "./screens/ShiftMeals";
import { SettleUp } from "./screens/SettleUp";
import { Kitty } from "./screens/Kitty";
import { Crew } from "./screens/Crew";
import { WrapUp } from "./screens/WrapUp";

const TABS: { route: Route; label: string; icon: () => ReactElement; also?: Route[] }[] = [
  { route: "home", label: "This Shift", icon: HomeIcon, also: ["here", "cook", "meals", "receipt", "close", "eat"] },
  { route: "me", label: "Me", icon: MeIcon },
  { route: "settle", label: "Settle Up", icon: SettleIcon },
  { route: "more", label: "More", icon: MoreIcon, also: ["kitty", "crew", "settings", "wrap-up"] },
];

export function App() {
  const route = useRoute();
  const { shift, isTreasurer } = useStore();
  // Lives here, above the screens, so it survives the screen change after a save.
  const [toast, setToast] = useState("");

  // In-app links become history entries the app knows about, so Back (button or swipe) steps back one page.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href^='#']") as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      const r = parseRoute(a.getAttribute("href") ?? "#");
      if (r !== parseRoute(location.hash)) go(r);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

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
      <EdgeSwipe enabled={route !== "home"} />
      <main>
        {toast && (route === "home" || route === "me") && <div role="status" className="toast" style={{ marginBottom: 14 }}>{toast}</div>}
        {route === "home" && (isTreasurer ? <ControlPanel /> : <Home />)}
        {route === "me" && <Home />}
        {route === "here" && <RollCall />}
        {route === "cook" && <CookPick />}
        {route === "meals" && <ShiftMeals />}
        {route === "close" && <CloseOut onSaved={setToast} />}
        {route === "eat" && <WhoEating />}
        {route === "more" && <MoreMenu />}
        {route === "settings" && <Settings />}
        {route === "receipt" && <AddReceipt onSaved={setToast} />}
        {route === "settle" && <SettleUp />}
        {route === "kitty" && <Kitty />}
        {route === "crew" && <Crew />}
        {route === "wrap-up" && <WrapUp />}
      </main>
      <nav className="nav" aria-label="Main" style={{ gridTemplateColumns: `repeat(${isTreasurer ? 4 : 3}, minmax(0, 1fr))` }}>
        {TABS.filter((t) => t.route !== "me" || isTreasurer).map((t) => {
          const label = t.route === "home" && isTreasurer ? "Run Shift" : t.label;
          const on = route === t.route || (t.also ?? []).includes(route);
          return (
            <a key={t.route} href={href(t.route)} aria-current={on ? "page" : undefined}>
              <t.icon />
              {label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
