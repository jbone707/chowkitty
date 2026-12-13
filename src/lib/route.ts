import { useEffect, useState } from "react";

export type Route = "home" | "log" | "receipt" | "settle" | "kitty" | "crew" | "wrap-up";

const ROUTES: Route[] = ["home", "log", "receipt", "settle", "kitty", "crew", "wrap-up"];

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

export function go(route: Route): void {
  location.hash = href(route);
}

/** Every page has its own title. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title + " · Chowkitty";
  }, [title]);
}
