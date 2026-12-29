import { parseArgs } from 'node:util';
import { decideByRules } from '../clerk/rules';
import { average, scoreAgent } from '../clerk/score';
import type { AgentLevel } from '../clerk/views';
import { CAUSE_IDS } from '../sim/causes';
import { fail, wholeNumber } from './options';

/** Scores the hand-written stand-ins for all three agents. */
function main(): void {
  const { values } = parseArgs({
    options: { evenings: { type: 'string', default: '100' }, seed: { type: 'string', default: '0' } },
  });
  const evenings = wholeNumber(values.evenings, 'evenings', 1);
  const first = wholeNumber(values.seed, 'seed', 0);
  const seeds = Array.from({ length: evenings }, (_, i) => first + i);
  const levels: AgentLevel[] = [1, 2, 3];
  const results = levels.map((level) => CAUSE_IDS.map((cause) => scoreAgent(level, decideByRules, cause, seeds)));

  const percent = (share: number): string => `${(share * 100).toFixed(1)}%`.padStart(9);
  console.log(`Tickets sent to the right role, over ${evenings} evenings per failure\n`);
  console.log(`${''.padEnd(26)}${levels.map((level) => `Agent ${level}`.padStart(9)).join('')}  complaints`);
  CAUSE_IDS.forEach((cause, i) => {
    const row = results.map((scores) => scores[i]!);
    console.log(`${cause.padEnd(26)}${row.map((s) => percent(s.correct / s.complaints)).join('')}${String(row[0]!.complaints).padStart(12)}`);
  });
  console.log(`${'average'.padEnd(26)}${results.map((scores) => percent(average(scores))).join('')}`);
}

try {
  main();
} catch (error) {
  fail(error);
}
