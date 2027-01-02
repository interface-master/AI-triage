import { parseArgs } from 'node:util';
import type { DecideOptions } from '../clerk/agent';
import { pickCases } from '../clerk/cases';
import { DailyLimitReached } from '../clerk/gemini';
import { buildHistory } from '../clerk/history';
import { decideByLookUp } from '../clerk/look-up';
import type { Score } from '../clerk/score';
import { decideByCounts } from '../clerk/ticket-counts';
import { buildCase, type AgentLevel } from '../clerk/views';
import { CAUSES, type CauseId } from '../sim/causes';
import { askAgent, openModel, type Guess } from './models';
import { fail, wholeNumber } from './options';
import { printResults } from './results';

/** Each step adds one kind of help to the step before it. */
const STEPS: { name: string; level: AgentLevel; options: DecideOptions }[] = [
  { name: '1 Complaint', level: 1, options: {} },
  { name: '2 Logs', level: 2, options: {} },
  { name: '2 Timings', level: 2, options: { guide: true, timings: true } },
  { name: '3 Tickets', level: 3, options: { guide: true, timings: true } },
  { name: '3 Counts', level: 3, options: { guide: true, timings: true, counts: true } },
];
const COLUMNS = [...STEPS.map(({ name }) => name), 'Look-up', 'Counts only'];
const PAST_EVENINGS = 200;

/** The final comparison: one model, every step, on complaints kept back for this. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      model: { type: 'string' },
      thinking: { type: 'string' },
      cases: { type: 'string', default: '10' },
      seed: { type: 'string', default: '5000' },
      'per-minute': { type: 'string', default: '10' },
    },
  });
  if (!values.model) throw new Error('Choose a model, such as --model qwen3.5:9b');
  const { name, ask } = openModel(values.model, values.thinking, wholeNumber(values['per-minute'], 'per-minute', 1));
  const seed = wholeNumber(values.seed, 'seed', 0);
  const cases = pickCases(wholeNumber(values.cases, 'cases', 1), seed);
  const past = buildHistory(PAST_EVENINGS);

  const results = new Map<CauseId, Score[]>();
  let done = 0;
  try {
    for (const { cause, complaint, records } of cases) {
      const guesses: Guess[] = [];
      for (const { level, options } of STEPS) guesses.push((await askAgent(buildCase(records, complaint, level, past), ask, options)).role);
      const incident = { complaint, logs: buildCase(records, complaint, 2).logs! };
      guesses.push(decideByLookUp(incident, past), decideByCounts(incident, past));

      const scores = results.get(cause) ?? COLUMNS.map(() => ({ cause, complaints: 0, correct: 0 }));
      results.set(cause, scores);
      scores.forEach((score, i) => {
        score.complaints += 1;
        if (guesses[i] === CAUSES[cause].role) score.correct += 1;
      });
      done += 1;
      process.stderr.write(`\r${done} of ${cases.length} complaints   `);
    }
  } catch (error) {
    if (!(error instanceof DailyLimitReached)) throw error;
    console.log(`${error.message} The answers so far are saved, so run the same command tomorrow to finish.\n`);
  } finally {
    process.stderr.write('\n');
  }
  if (done === 0) return;
  console.log(`Final comparison for ${name}, on ${done} of ${cases.length} complaints (seed ${seed}). The number is the agent.\n`);
  printResults(COLUMNS, results);
}

main().catch(fail);
