import { Random } from '../sim/random';
import { ROLES } from '../sim/types';
import type { Records } from './types';

export interface MessOptions {
  /** Share of timeline, seating and equipment records that nobody wrote down. */
  missing: number;
  /** One role's clock is wrong by up to this many minutes. */
  clockDrift: number;
}

export const USUAL_MESS: MessOptions = { missing: 0.1, clockDrift: 2 };

/**
 * The records as the clerk sees them: some rows are missing and one clock is wrong.
 * Orders and complaints are always complete, because the clerk has to start somewhere.
 */
export function addMess(records: Records, seed: number, { missing, clockDrift }: MessOptions = USUAL_MESS): Records {
  const random = new Random(seed);
  const driftingRole = random.pick(ROLES);
  const drift = random.between(-clockDrift, clockDrift);
  const written = <T>(rows: T[]): T[] => rows.filter(() => !random.chance(missing));

  return {
    ...records,
    seatings: written(records.seatings),
    readings: written(records.readings),
    events: written(records.events).map((event) =>
      event.role === driftingRole ? { ...event, at: event.at + drift } : event,
    ),
  };
}
