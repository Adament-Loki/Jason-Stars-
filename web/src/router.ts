import { useEffect, useState } from "react";

export type NewStep = "editor" | "events" | "players" | "parameters";

export type Route =
  | { name: "launcher" }
  | { name: "admin" }
  | { name: "new"; step: NewStep }
  | { name: "game"; id: string }
  | { name: "races" }
  | { name: "notFound"; path: string };

const NEW_STEPS = new Set<NewStep>(["editor", "events", "players", "parameters"]);

export function splitPath(path: string): { pathname: string; search: string } {
  const hash = path.indexOf("#");
  const withoutHash = hash === -1 ? path : path.slice(0, hash);
  const query = withoutHash.indexOf("?");
  if (query === -1) return { pathname: withoutHash || "/", search: "" };
  return { pathname: withoutHash.slice(0, query) || "/", search: withoutHash.slice(query) };
}

export function matchRoute(path: string): Route {
  const { pathname } = splitPath(path);
  const trimmed = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (trimmed === "/") return { name: "launcher" };
  if (trimmed === "/admin") return { name: "admin" };
  if (trimmed === "/races") return { name: "races" };
  const created = /^\/new\/([^/]+)$/.exec(trimmed);
  if (created && NEW_STEPS.has(created[1] as NewStep)) return { name: "new", step: created[1] as NewStep };
  const game = /^\/game\/([^/]+)$/.exec(trimmed);
  if (game?.[1]) return { name: "game", id: decodeURIComponent(game[1]) };
  return { name: "notFound", path: trimmed };
}

export function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

export function navigate(path: string, mode: "push" | "replace" = "push"): void {
  if (mode === "replace") window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function usePath(): string {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return path;
}

export function adminRedirect(path: string): string | null {
  const { pathname, search } = splitPath(path);
  if (pathname !== "/" || search === "") return null;
  const params = new URLSearchParams(search);
  if (params.get("tech-editor") === "1" || params.get("tech-tree") === "1") return `/admin${search}`;
  return null;
}
