import { useEffect, useState } from "react";

// Plain #name routes: claude.ai previews only pass a bare #name through.
// A screen about one meal reads that meal's id from focusMeal().

export type Route = "home" | "me" | "here" | "cook" | "receipt" | "close" | "settle" | "more" | "kitty" | "crew" | "settings" | "wrap-up";

const ROUTES: Route[] = ["home", "me", "here", "cook", "receipt", "close", "settle", "more", "kitty", "crew", "settings", "wrap-up"];

export function href(route: Route): string {
  return route === "home" ? "#" : "#" + route;
}

function parse(hash: string): Route {
  const r = hash.replace(/^#\/?/, "") as Route;
  return ROUTES.includes(r) ? r : "home";
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parse(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

const FOCUS = "chowkitty:focus";

/** Go to a screen, optionally about one planned meal. */
export function go(route: Route, mealId?: string): void {
  try {
    if (mealId) sessionStorage.setItem(FOCUS, mealId);
  } catch {
    // Private mode: the screen falls back to the next meal.
  }
  location.hash = href(route);
}

export function focusMeal(): string | null {
  try {
    return sessionStorage.getItem(FOCUS);
  } catch {
    return null;
  }
}

/** Every page has its own title. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title + " · Chowkitty";
  }, [title]);
}
