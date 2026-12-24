// Per account, per report. Library and saved queue sizes are independent.
export const MAX_SIMULTANEOUS_GAMES = 32;

// Prepare the library once, even when the dashboard asks for every group.
export function gameRotation(games: number[], priorities: number[] = [], balanced = false, previousOrder: number[] = []) {
  const unique = new Set(games);
  const pins = [...new Set(priorities)].filter(id => unique.has(id)).slice(0, MAX_SIMULTANEOUS_GAMES);
  for (const id of pins) unique.delete(id);
  const rest = [...unique];
  const slots = MAX_SIMULTANEOUS_GAMES - pins.length;
  // The preview only needs enough groups to show each eligible game once.
  // Balanced groups continue around the ring even after the preview ends.
  const count = slots && rest.length ? Math.ceil(rest.length / slots) : pins.length ? 1 : 0;
  let start = 0;
  if (balanced && previousOrder.length && rest.length) {
    // Keep the current game or its first surviving successor after a library,
    // goal or pin change. On restart only the anchor is retained on disk.
    const anchor = previousOrder.find(id => unique.has(id));
    start = anchor === undefined
      ? Math.max(0, rest.findIndex(id => id > previousOrder[0]!))
      : rest.indexOf(anchor);
  }
  function offset(batch: number) {
    if (count <= 1) return start;
    return balanced ? (start + batch * slots) % rest.length : (batch % count) * slots;
  }
  function group(batch: number): number[] {
    if (!slots || !rest.length) return [...pins];
    const first = offset(batch);
    // Wrap the final partial group to keep all available slots occupied.
    const rotating = Array.from({length: Math.min(slots, rest.length)}, (_, index) => rest[(first + index) % rest.length]!);
    return [...pins, ...rotating];
  }
  function orderFrom(batch: number) {
    const first = offset(batch);
    return first ? rest.slice(first).concat(rest.slice(0, first)) : rest;
  }
  return { count, group, pins, orderFrom };
}

export function gameBatch(games: number[], batch: number, priorities: number[] = [], balanced = false): number[] {
  return gameRotation(games, priorities, balanced).group(batch);
}

export function batchCount(games: number[], priorities: number[] = []): number {
  return gameRotation(games, priorities).count;
}
