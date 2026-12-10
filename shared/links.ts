/** Tira o identificador da sala de um código, de um link ou de um texto colado. */
export function extractToken(raw: string): string {
  const text = raw.trim();
  const fromHash = text.match(/#(?:s|l)\/([A-Za-z0-9~_-]+)/);
  if (fromHash) return fromHash[1];
  const full = text.match(/([A-Za-z0-9]{4,6}~[A-Za-z0-9]{22})/);
  if (full) return full[1];
  return text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

/** As letras que aparecem grandes na sala. O miolo depois do ~ fica só no link. */
export function shortCode(token: string): string {
  return token.split("~")[0].replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6);
}
