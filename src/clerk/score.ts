import { addMess } from '../records/mess';
import { CAUSES, type CauseId } from '../sim/causes';
import { runEvening } from '../sim/restaurant';
import type { RoleName } from '../sim/types';
import { buildCase, type AgentLevel, type CaseView } from './views';

export type Decide = (view: CaseView) => RoleName;
export interface Score { cause: CauseId; complaints: number; correct: number }

/** Runs an agent on every complaint from a set of evenings and compares it with the answer key. */
export function scoreAgent(level: AgentLevel, decide: Decide, cause: CauseId, seeds: number[]): Score {
  const score: Score = { cause, complaints: 0, correct: 0 };
  for (const seed of seeds) {
    const evening = runEvening({ seed, cause });
    const records = addMess(evening.records, seed);
    const truth = new Map(evening.answerKey.complaintCauses.map((c) => [c.complaintId, c.cause]));
    for (const complaint of records.complaints) {
      const trueCause = truth.get(complaint.id);
      if (!trueCause) continue; // Bad luck, with nobody to blame.
      score.complaints += 1;
      if (decide(buildCase(records, complaint, level)) === CAUSES[trueCause].role) score.correct += 1;
    }
  }
  return score;
}

/** Every failure counts equally, however many complaints it caused. */
export function average(scores: Score[]): number {
  return scores.reduce((total, s) => total + s.correct / s.complaints, 0) / scores.length;
}
