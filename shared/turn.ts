/** Ordem serpentina: 1-2-3, 3-2-1, 1-2-3... */
export function snakePlayerId(playerIds: string[], pickIndex: number): string | null {
  const total = playerIds.length;
  if (!total || pickIndex < 0) return null;
  const round = Math.floor(pickIndex / total);
  const place = pickIndex % total;
  const index = round % 2 === 0 ? place : total - 1 - place;
  return playerIds[index] ?? null;
}
