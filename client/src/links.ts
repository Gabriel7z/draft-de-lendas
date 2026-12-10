import { extractToken, shortCode } from "../../shared/links";

export { extractToken, shortCode };

export function tokenFromLocation(): string {
  const hash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
  const fromHash = hash.match(/^s\/([A-Za-z0-9~_-]{4,80})$/);
  if (fromHash) return fromHash[1];
  const query = new URLSearchParams(window.location.search).get("sala");
  if (query) return extractToken(query);
  const path = window.location.pathname.match(/\/s\/([A-Za-z0-9]{4,6})\/?$/);
  return path ? path[1].toUpperCase() : "";
}

export function roomUrl(token: string): string {
  const url = new URL(import.meta.env.BASE_URL, window.location.origin);
  url.hash = `s/${token}`;
  return url.href;
}

export function leagueTokenFromLocation(): string {
  const hash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
  const fromHash = hash.match(/^l\/([A-Za-z0-9~_-]{4,80})$/);
  return fromHash ? fromHash[1] : "";
}

export function leagueUrl(token: string): string {
  const url = new URL(import.meta.env.BASE_URL, window.location.origin);
  url.hash = `l/${token}`;
  return url.href;
}

export function setLeagueHash(token: string | null): void {
  const next = token ? `#l/${token}` : "";
  if ((window.location.hash || "") === next) return;
  const path = `${window.location.pathname}${window.location.search}${next}`;
  window.history.pushState({ league: token }, "", path);
}

export function setRoomHash(token: string | null): void {
  const next = token ? `#s/${token}` : "";
  if ((window.location.hash || "") === next) return;
  const path = `${window.location.pathname}${window.location.search}${next}`;
  window.history.pushState({ token }, "", path);
}
