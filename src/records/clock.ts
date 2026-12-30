const OPENING_TIME = Date.UTC(2027, 0, 8, 17, 0);

/** Minutes since opening, as a time on the restaurant's wall clock. */
export function clock(minutes: number): string {
  return new Date(OPENING_TIME + minutes * 60_000).toISOString().replace('Z', '');
}
