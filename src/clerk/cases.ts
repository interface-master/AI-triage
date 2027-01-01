import { addMess } from '../records/mess';
import type { Complaint, Records } from '../records/types';
import { CAUSE_IDS, type CauseId, type Culprits } from '../sim/causes';
import { Random } from '../sim/random';
import { runEvening } from '../sim/restaurant';

export interface TestCase { cause: CauseId; records: Records; complaint: Complaint }

/**
 * Picks a small, even set of complaints: one per evening, the same number for each failure.
 * The failures take turns, so a run that stops early still covers all of them.
 */
export function pickCases(perFailure: number, firstSeed: number, culprits: Culprits = {}, causes: readonly CauseId[] = CAUSE_IDS): TestCase[] {
  const cases: TestCase[] = [];
  const nextSeed = new Map<CauseId, number>(causes.map((cause) => [cause, firstSeed]));
  for (let round = 0; round < perFailure; round++) {
    for (const cause of causes) {
      for (;;) {
        const seed = nextSeed.get(cause) as number;
        nextSeed.set(cause, seed + 1);
        const evening = runEvening({ seed, cause, culprits });
        const records = addMess(evening.records, seed);
        const blamed = new Set(evening.answerKey.complaintCauses.filter((c) => c.cause === cause).map((c) => c.complaintId));
        const complaints = records.complaints.filter((complaint) => blamed.has(complaint.id));
        if (complaints.length === 0) continue; // A lucky evening. Try the next one.
        cases.push({ cause, records, complaint: new Random(seed).pick(complaints) });
        break;
      }
    }
  }
  return cases;
}
