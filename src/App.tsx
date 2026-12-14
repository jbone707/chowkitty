import { useEffect, useState, type ReactElement } from "react";
import { HomeIcon, KittyIcon, MeIcon, MoreIcon, SettleIcon } from "./components/icons";
import { go, href, parseRoute, useRoute, type Route } from "./lib/route";
import { useStore } from "./lib/store";
import { EdgeSwipe } from "./components/EdgeSwipe";
import { Home } from "./screens/Home";
import { WhoEating } from "./screens/WhoEating";
import { Balance } from "./screens/Balance";
import { PastShift, ShiftCalendar } from "./screens/ShiftCalendar";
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
import { AccountScreen } from "./screens/Account";
import { useCloud } from "./lib/cloudStore";
import { Pay } from "./screens/Pay";
import { PayApps } from "./screens/PayApps";
import { PaymentCheck } from "./screens/PaymentCheck";
import { Help } from "./screens/Help";

const TABS: { route: Route; label: string; icon: () => ReactElement; also?: Route[] }[] = [
  // Me is first and the same for everyone. Run Shift is the treasurer's control panel.
  { route: "home", label: "Me", icon: MeIcon, also: ["me", "receipt", "pay", "payapps"] },
  { route: "run", label: "Run Shift", icon: HomeIcon, also: ["here", "cook", "meals", "close", "eat", "calendar", "past"] },
  // The treasurer's Balance replaces Settle Up in their tabs; Settle Up is a link from it.
  { route: "balance", label: "Balance", icon: KittyIcon, also: ["settle", "check"] },
  { route: "settle", label: "Settle Up", icon: SettleIcon },
  { route: "more", label: "More", icon: MoreIcon, also: ["kitty", "crew", "settings", "wrap-up", "account", "help"] },
];

export function App() {
  const route = useRoute();
  const { shift, isTreasurer } = useStore();
  const cloud = useCloud();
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
      <EdgeSwipe enabled={!["home", "run", "balance", "more"].includes(route) && !(route === "settle" && !isTreasurer)} />
      <main>
        {cloud?.note && (
          <div role="alert" className="toast" style={{ marginBottom: 14, display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
            <span>{cloud.note}</span>
            <button type="button" className="link-btn" style={{ color: "#fff" }} onClick={cloud.clearNote}>OK</button>
          </div>
        )}
        {toast && (route === "home" || route === "me" || route === "run") && <div role="status" className="toast" style={{ marginBottom: 14 }}>{toast}</div>}
        {(route === "home" || route === "me") && <Home />}
        {route === "pay" && <Pay />}
        {route === "payapps" && <PayApps />}
        {route === "check" && (isTreasurer ? <PaymentCheck /> : <Home />)}
        {route === "run" && (isTreasurer ? <ControlPanel /> : <Home />)}
        {route === "calendar" && (isTreasurer ? <ShiftCalendar /> : <Home />)}
        {route === "past" && (isTreasurer ? <PastShift /> : <Home />)}
        {route === "here" && <RollCall />}
        {route === "cook" && <CookPick />}
        {route === "meals" && <ShiftMeals />}
        {route === "close" && <CloseOut onSaved={setToast} />}
        {route === "eat" && <WhoEating />}
        {route === "more" && <MoreMenu />}
        {route === "settings" && <Settings />}
        {route === "receipt" && <AddReceipt onSaved={setToast} />}
        {route === "settle" && (isTreasurer ? <SettleUp /> : <Home />)}
        {route === "balance" && <Balance />}
        {route === "kitty" && (isTreasurer ? <Balance /> : <Kitty />)}
        {route === "crew" && <Crew part="preview" />}
        {route === "wrap-up" && <WrapUp />}
        {route === "account" && <AccountScreen />}
        {route === "help" && <Help />}
      </main>
      <nav className="nav" aria-label="Main" style={{ gridTemplateColumns: `repeat(${isTreasurer ? 4 : 3}, minmax(0, 1fr))` }}>
        {TABS.filter((t) => (t.route === "run" || t.route === "balance" ? isTreasurer : t.route === "settle" ? false : true)).map((t) => {
          const label = t.label;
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
