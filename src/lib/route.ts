import { useEffect, useState } from "react";

// Plain #name routes: claude.ai previews only pass a bare #name through.
// A screen about one meal reads that meal's id from focusMeal().

export type Route = "home" | "me" | "run" | "calendar" | "past" | "balance" | "here" | "meals" | "cook" | "receipt" | "close" | "eat" | "settle" | "more" | "kitty" | "crew" | "settings" | "wrap-up" | "account" | "pay" | "payapps" | "check" | "help";

const ROUTES: Route[] = ["home", "me", "run", "calendar", "past", "balance", "here", "meals", "cook", "receipt", "close", "eat", "settle", "more", "kitty", "crew", "settings", "wrap-up", "account", "pay", "payapps", "check", "help"];

export function href(route: Route): string {
  return route === "home" ? "#" : "#" + route;
}

export function parseRoute(hash: string): Route {
  return parse(hash);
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
    window.addEventListener("popstate", on);
    return () => {
      window.removeEventListener("hashchange", on);
      window.removeEventListener("popstate", on);
    };
  }, []);
  return route;
}

const FOCUS = "chowkitty:focus";

/**
 * Go to a screen, optionally about one planned meal. Each screen is its own
 * history entry, so the phone's back swipe and back button work.
 */
export function go(route: Route, mealId?: string): void {
  try {
    if (mealId) sessionStorage.setItem(FOCUS, mealId);
  } catch {
    // Private mode: the screen falls back to the next meal.
  }
  try {
    history.pushState({ chowkitty: true }, "", href(route) || "#");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } catch {
    location.hash = href(route);
  }
}

/** After saving a form: step back to where you came from, so Back doesn't reopen the form. */
export function finish(): void {
  if ((history.state as { chowkitty?: boolean } | null)?.chowkitty) history.back();
  else location.replace(href("home") || "#");
}

/** One step back, or home if there's nowhere to go back to inside the app. */
export function back(): void {
  if ((history.state as { chowkitty?: boolean } | null)?.chowkitty) history.back();
  else if (parse(location.hash) !== "home") location.replace("#");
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
