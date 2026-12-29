import { addMess } from '../records/mess';
import { CAUSES, type CauseId } from '../sim/causes';
import { runEvening } from '../sim/restaurant';
import type { RoleName } from '../sim/types';
import { buildCase, type AgentLevel, type CaseView, type PastTicket } from './views';

export type Decide = (view: CaseView) => RoleName;
export interface Score { cause: CauseId; complaints: number; correct: number }

export interface ScoreOptions {
  seeds: number[];
  /** Solved tickets. Only agent 3 gets to see them. */
  past: PastTicket[];
  /** How long the clerk may wait for more complaints before its answer counts. */
  waitMinutes?: number;
}

/** Runs an agent on every complaint from a set of evenings and compares it with the answer key. */
export function scoreAgent(level: AgentLevel, decide: Decide, cause: CauseId, options: ScoreOptions): Score {
  const { seeds, past, waitMinutes = 0 } = options;
  const score: Score = { cause, complaints: 0, correct: 0 };
  for (const seed of seeds) {
    const evening = runEvening({ seed, cause });
    const records = addMess(evening.records, seed);
    const truth = new Map(evening.answerKey.complaintCauses.map((c) => [c.complaintId, c.cause]));
    for (const complaint of records.complaints) {
      const trueCause = truth.get(complaint.id);
      if (!trueCause) continue; // Bad luck, with nobody to blame.
      score.complaints += 1;
      if (decide(buildCase(records, complaint, level, past, complaint.at + waitMinutes)) === CAUSES[trueCause].role) score.correct += 1;
    }
  }
  return score;
}

/** Every failure counts equally, however many complaints it caused. */
export function average(scores: Score[]): number {
  return scores.reduce((total, s) => total + s.correct / s.complaints, 0) / scores.length;
}
