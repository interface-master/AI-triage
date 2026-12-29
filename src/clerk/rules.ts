import type { RoleName } from '../sim/types';
import type { CaseView, Timeline } from './views';

/** A delay shorter than this is normal, or could be a wrong clock. */
const SUSPICIOUS_MINUTES = 5;
const RECENT_MINUTES = 45;
const LAMP_WORKING_ABOVE = 45;

/**
 * Hand-written stand-ins for the three agents. They show how much each extra
 * layer of context is worth before any AI is involved, and give it a score to beat.
 */
export function decideByRules(view: CaseView): RoleName {
  const { complaint, item, timeline, wider } = view;
  if (!timeline) return item.madeBy;

  const ownSuspect = complaint.text.match(/salty|strange|off about/) ? null : slowestRole(timeline);
  if (!wider) return ownSuspect ?? item.madeBy;

  if (/salty/.test(complaint.text)) {
    const sameBatch = wider.earlier.some((other) =>
      /salty/.test(other.complaint.text) && other.item.madeBy !== item.madeBy && other.item.prepBatch === wider.item.prepBatch);
    return sameBatch ? 'prep-cook' : item.madeBy;
  }
  if (/strange|off about/.test(complaint.text)) {
    const sameRack = wider.earlier.some((other) =>
      /strange|off about/.test(other.complaint.text) && other.item.madeBy !== item.madeBy && other.item.rack === wider.item.rack);
    return sameRack ? 'dishwasher' : item.madeBy;
  }

  const lamp = wider.readings.filter((reading) => reading.equipment === 'heat lamp').at(-1);
  if (!ownSuspect && lamp && lamp.celsius < LAMP_WORKING_ABOVE) return 'maintenance';

  const recent = wider.earlier.filter((other) => complaint.at - other.complaint.at <= RECENT_MINUTES);
  const suspects = [ownSuspect, ...recent.map((other) => slowestRole(other.timeline))];
  return mostCommon(suspects.filter((role) => role !== null)) ?? item.madeBy;
}

/** Whoever added the longest unexplained wait to this course, if anyone did. */
function slowestRole({ dueAt, events }: Timeline): RoleName | null {
  const waits = new Map<RoleName, number>();
  const note = (role: RoleName, wait: number): void => {
    waits.set(role, Math.max(wait, waits.get(role) ?? 0));
  };

  const finished = events.filter((event) => event.event === 'finished');
  for (const event of finished) note(event.role, Math.abs(event.at - dueAt));

  const called = events.find((event) => event.event === 'called')?.at;
  const pickedUp = events.find((event) => event.event === 'picked-up')?.at;
  const lastFinished = Math.max(dueAt, ...finished.map((event) => event.at));
  const calledBy = called ?? pickedUp;
  if (calledBy !== undefined) note('expediter', calledBy - lastFinished);
  if (called !== undefined && pickedUp !== undefined) note('waiter', pickedUp - called);

  const [role, wait] = [...waits].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return wait >= SUSPICIOUS_MINUTES ? role : null;
}

function mostCommon(roles: RoleName[]): RoleName | undefined {
  const counts = new Map<RoleName, number>();
  for (const role of roles) counts.set(role, (counts.get(role) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}
