import type { RoleName } from '../sim/types';
import { cluesIn, NOT_USED } from './clues';
import type { Incident, PastTicket } from './views';

/** What a complaint looks like before anyone asks which equipment was used. */
const LOOK = ['symptom', 'slowest', 'heat lamp'];
/** The records to count by, in the words the logs use. */
const RECORDS = ['terminal', 'pager', 'last burner', 'tub', 'washer', 'shelf', 'supplier'];

export interface Count { label: string; total: number; solvedBy: [RoleName, number][] }

/** Searches the full ticket history: how were complaints that looked like this one solved, and does any of its equipment stand out? */
export function countPastTickets(incident: Incident, past: PastTicket[]): Count[] {
  const mine = cluesIn(incident);
  const alike = past.map((ticket) => ({ ticket, clues: cluesOf(ticket) }))
    .filter(({ clues }) => LOOK.every((name) => clues.get(name) === mine.get(name)));
  const counts = [count('All of them', alike.map(({ ticket }) => ticket))];
  for (const name of RECORDS) {
    const value = mine.get(name);
    if (value === undefined || value === NOT_USED) continue;
    counts.push(count(`Those using ${value}`, alike.filter(({ clues }) => clues.get(name) === value).map(({ ticket }) => ticket)));
  }
  return counts;
}

export function describeCounts(incident: Incident, past: PastTicket[]): string {
  const lines = countPastTickets(incident, past).map(({ label, total, solvedBy }) =>
    `- ${label} (${total}): ${solvedBy.map(([role, tickets]) => `${role} ${Math.round((tickets / total) * 100)}%`).join(', ') || 'none'}`);
  return `# How every similar past ticket was solved
Counted from the full history, for complaints with the same problem and the same longest wait. If one row is very different from the first, that equipment or supply may matter.

${lines.join('\n')}`;
}

/** A score for the AI to beat: take the answer from whichever row differs most from the first, with no reading. */
export function decideByCounts(incident: Incident, past: PastTicket[]): RoleName {
  const [all, ...rows] = countPastTickets(incident, past);
  const usual = new Map(all!.solvedBy);
  let best = { role: all!.solvedBy[0]?.[0] ?? incident.logs.item.station, share: 0 };
  for (const { total, solvedBy } of rows) {
    const [role, tickets] = solvedBy[0] ?? [];
    if (!role || !tickets) continue;
    const rise = tickets / total - (usual.get(role) ?? 0) / all!.total;
    if (rise > best.share && rise > 0.2) best = { role, share: rise };
  }
  return best.role;
}

function count(label: string, tickets: PastTicket[]): Count {
  const solvedBy = new Map<RoleName, number>();
  for (const ticket of tickets) solvedBy.set(ticket.solvedBy, (solvedBy.get(ticket.solvedBy) ?? 0) + 1);
  return { label, total: tickets.length, solvedBy: [...solvedBy].sort((a, b) => b[1] - a[1]).slice(0, 3) };
}

const known = new WeakMap<PastTicket, Map<string, string>>();
function cluesOf(ticket: PastTicket): Map<string, string> {
  const clues = known.get(ticket) ?? cluesIn(ticket);
  known.set(ticket, clues);
  return clues;
}
