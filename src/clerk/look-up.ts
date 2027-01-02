import type { RoleName } from '../sim/types';
import { cluesIn, fridgeIsWarm, NOT_USED } from './clues';
import type { Incident, PastTicket } from './views';

/** Enough to nearly always include a ticket with the right answer, and short enough for a small model to read. */
const TICKETS_TO_READ = 8;
const MOST_ALIKE = 2;

/**
 * "usual" is what every result up to the new failures used.
 * "varied" also compares fridge readings, and shows at most 2 tickets with the same closing note,
 * so that a common problem can't crowd out one that was only solved a few times.
 */
export const SEARCHES = ['usual', 'varied'] as const;
export type Search = (typeof SEARCHES)[number];

interface Index { clues: Map<string, string>[]; seen: Map<string, number> }
const indexes: Record<Search, WeakMap<PastTicket[], Index>> = { usual: new WeakMap(), varied: new WeakMap() };

/**
 * Finds the past tickets most like this one, by comparing their logs. An agent can't read thousands of tickets.
 * How a ticket was solved never makes it more alike, so finding a ticket is not the same as knowing the answer.
 */
export function findSimilar(incident: Incident, past: PastTicket[], search: Search = 'usual'): PastTicket[] {
  const { clues, seen } = indexOf(past, search);
  const mine = cluesFor(incident, search);
  const ranked = past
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
    .map(({ ticket }) => ticket);
  return (search === 'varied' ? withVariety(ranked) : ranked).slice(0, TICKETS_TO_READ);
}

function withVariety(ranked: PastTicket[]): PastTicket[] {
  const shown = new Map<string, number>();
  return ranked.filter(({ sign }) => {
    const before = shown.get(sign) ?? 0;
    shown.set(sign, before + 1);
    return before < MOST_ALIKE;
  });
}

function cluesFor(incident: Incident, search: Search): Map<string, string> {
  const clues = cluesIn(incident);
  if (search === 'varied' && fridgeIsWarm(incident.logs)) clues.set('fridge', 'warm');
  return clues;
}

/** A score for the AI to beat: skip the reading, and copy the most common answer among the tickets found. */
export function decideByLookUp(incident: Incident, past: PastTicket[], search: Search = 'usual'): RoleName {
  const counts = new Map<RoleName, number>();
  for (const { solvedBy } of findSimilar(incident, past, search)) counts.set(solvedBy, (counts.get(solvedBy) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? incident.logs.item.station;
}

function indexOf(past: PastTicket[], search: Search): Index {
  const known = indexes[search].get(past);
  if (known) return known;
  const clues = past.map((ticket) => cluesFor(ticket, search));
  const seen = new Map<string, number>();
  for (const found of clues) for (const [name, value] of found) seen.set(`${name} ${value}`, (seen.get(`${name} ${value}`) ?? 0) + 1);
  const index = { clues, seen };
  indexes[search].set(past, index);
  return index;
}
