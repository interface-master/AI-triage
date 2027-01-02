import { addMess } from '../records/mess';
import { CAUSE_IDS, closingNotes, type Culprits } from '../sim/causes';
import { Random } from '../sim/random';
import { runEvening } from '../sim/restaurant';
import { decideFromLogs } from './rules';
import { findLogs, type PastTicket } from './views';

/** Past evenings use seeds far away from any test evening, so no test case is ever in the history. */
const FIRST_PAST_SEED = 1_000_000_000;
/** Real ticket histories contain mistakes. This share was closed with the wrong resolution. */
const CLOSED_WRONGLY = 0.03;

export interface Restaurant {
  /** Which equipment is at fault here, where it differs from the usual. */
  culprits?: Culprits;
  firstSeed?: number;
}

/** Solved tickets from earlier evenings, when the same equipment and suppliers were already in use. */
export function buildHistory(evenings: number, { culprits = {}, firstSeed = FIRST_PAST_SEED }: Restaurant = {}): PastTicket[] {
  const random = new Random(firstSeed);
  const past: PastTicket[] = [];
  for (let i = 0; i < evenings; i++) {
    const seed = firstSeed + i;
    const evening = runEvening({ seed, cause: random.pick(CAUSE_IDS), culprits });
    const records = addMess(evening.records, seed);
    const causes = new Map(evening.answerKey.complaintCauses.map((c) => [c.complaintId, c.cause]));
    for (const complaint of records.complaints) {
      const trueCause = causes.get(complaint.id);
      if (!trueCause) continue;
      const recorded = closingNotes(random.chance(CLOSED_WRONGLY) ? random.pick(CAUSE_IDS) : trueCause, culprits);
      const incident = { complaint, logs: findLogs(records, complaint, complaint.at) };
      // Before anyone could look back, tickets were filed from the logs alone.
      const firstFiledTo = decideFromLogs(incident);
      past.push({
        ...incident, firstFiledTo,
        rejection: firstFiledTo === recorded.role ? null : `Not ours. ${firstFiledTo} checked and was working normally.`,
        solvedBy: recorded.role, resolution: recorded.summary, sign: recorded.sign,
      });
    }
  }
  return past;
}
