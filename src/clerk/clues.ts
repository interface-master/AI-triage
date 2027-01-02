import type { RoleName } from '../sim/types';
import type { Incident, Logs } from './views';

/** A wait shorter than this is normal, or could be a wrong clock. */
const SUSPICIOUS_MINUTES = 5;
const LAMP_WORKING_ABOVE = 45;
const FRIDGE_WORKING_BELOW = 8;

export const NOT_USED = 'not used';

export type Symptom = 'cold' | 'salty' | 'strange';

export function symptomOf(text: string): Symptom {
  if (/salty/.test(text)) return 'salty';
  return /strange|off about/.test(text) ? 'strange' : 'cold';
}

export function lampIsOff({ readings }: Logs): boolean {
  const latest = readings.filter((reading) => reading.equipment === 'heat lamp').at(-1);
  return latest !== undefined && latest.celsius < LAMP_WORKING_ABOVE;
}

/** Only the varied search compares fridges. Nobody had seen one fail when the usual one was written. */
export function fridgeIsWarm({ readings }: Logs): boolean {
  const latest = readings.filter((reading) => reading.equipment === 'walk-in fridge').at(-1);
  return latest !== undefined && latest.celsius > FRIDGE_WORKING_BELOW;
}

/** Whoever the timeline says added the longest wait, if anyone did. */
export function slowestRole({ item: { dueAt }, events }: Logs): RoleName | null {
  const waits = new Map<RoleName, number>();
  const note = (role: RoleName, wait: number): void => {
    waits.set(role, Math.max(wait, waits.get(role) ?? 0));
  };

  const finished = events.filter((event) => event.event === 'finished');
  for (const event of finished) note(event.role, Math.abs(event.at - dueAt));

  const called = events.find((event) => event.event === 'called')?.at;
  const pickedUp = events.find((event) => event.event === 'picked-up')?.at;
  const lastFinished = Math.max(dueAt, ...finished.map((event) => event.at));
  // With no record of the call, the wait could be the expediter's or the waiter's.
  const calledBy = called ?? pickedUp;
  if (calledBy !== undefined) note('expediter', calledBy - lastFinished);
  if (called !== undefined && pickedUp !== undefined) note('waiter', pickedUp - called);

  const [role, wait] = [...waits].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return wait >= SUSPICIOUS_MINUTES ? role : null;
}

/** Everything the logs say about an incident, as short labels that can be compared across tickets. */
export function cluesIn({ complaint, logs }: Incident): Map<string, string> {
  const { item, orders, tickets, events } = logs;
  const symptom = symptomOf(complaint.text);
  const clues = new Map<string, string>([
    ['symptom', symptom],
    ['made by', item.station],
    ['heat lamp', lampIsOff(logs) ? 'off' : 'on'],
  ]);
  const add = (name: string, value: string | null | undefined): void => {
    if (value) clues.set(name, value);
  };

  if (symptom === 'cold') add('slowest', slowestRole(logs) ?? 'nobody');
  add('terminal', orders[0]?.terminal);
  add('pager', orders[0]?.pager);
  // An item made without a supplier or tub, such as a drink, rules them out.
  add('supplier', item.supplier ?? NOT_USED);
  add('tub', item.tub ?? NOT_USED);
  add('washer', item.washer ?? NOT_USED);
  add('shelf', item.shelf ?? NOT_USED);

  const lastFromSaute = events
    .filter((event) => event.event === 'finished' && event.role === 'saute')
    .sort((a, b) => b.at - a.at)[0];
  add('last burner', tickets.find((ticket) => ticket.componentId === lastFromSaute?.componentId)?.burner);
  return clues;
}
