import type { RoleName } from '../sim/types';
import { cluesIn, NOT_USED } from './clues';
import type { Incident, PastTicket } from './views';

/** Enough to nearly always include a ticket with the right answer, and short enough for a small model to read. */
const TICKETS_TO_READ = 8;

interface Index { clues: Map<string, string>[]; seen: Map<string, number> }
const indexes = new WeakMap<PastTicket[], Index>();

/**
 * Finds the past tickets most like this one, by comparing their logs. An agent can't read thousands of tickets.
 * It never looks at how a ticket was solved, so finding a ticket is not the same as knowing the answer.
 */
export function findSimilar(incident: Incident, past: PastTicket[], count = TICKETS_TO_READ): PastTicket[] {
  const { clues, seen } = indexOf(past);
  const mine = cluesIn(incident);
  return past
    .flatMap((ticket, i) => {
      const theirs = clues[i]!;
      if (theirs.get('symptom') !== mine.get('symptom')) return [];
      let likeness = 0;
      for (const [name, value] of mine) {
        // Sharing something rare says more than sharing something common.
        if (value !== NOT_USED && theirs.get(name) === value) likeness += Math.log(past.length / (seen.get(`${name} ${value}`) as number));
      }
      return [{ ticket, likeness }];
    })
    .sort((a, b) => b.likeness - a.likeness)
    .slice(0, count)
    .map(({ ticket }) => ticket);
}

/** A score for the AI to beat: skip the reading, and copy the most common answer among the tickets found. */
export function decideByLookUp(incident: Incident, past: PastTicket[]): RoleName {
  const counts = new Map<RoleName, number>();
  for (const { solvedBy } of findSimilar(incident, past)) counts.set(solvedBy, (counts.get(solvedBy) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? incident.logs.item.station;
}

function indexOf(past: PastTicket[]): Index {
  const known = indexes.get(past);
  if (known) return known;
  const clues = past.map(cluesIn);
  const seen = new Map<string, number>();
  for (const found of clues) for (const [name, value] of found) seen.set(`${name} ${value}`, (seen.get(`${name} ${value}`) ?? 0) + 1);
  const index = { clues, seen };
  indexes.set(past, index);
  return index;
}
