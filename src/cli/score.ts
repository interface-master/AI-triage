import { parseArgs } from 'node:util';
import { buildHistory } from '../clerk/history';
import { decideByRules } from '../clerk/rules';
import { scoreAgent } from '../clerk/score';
import type { AgentLevel } from '../clerk/views';
import { CAUSE_IDS } from '../sim/causes';
import { fail, wholeNumber } from './options';
import { printResults } from './results';

/** Scores the hand-written stand-ins for all three agents. */
function main(): void {
  const { values } = parseArgs({
    options: {
      evenings: { type: 'string', default: '50' },
      seed: { type: 'string', default: '0' },
      history: { type: 'string', default: '200' },
      wait: { type: 'string', default: '0' },
    },
  });
  const evenings = wholeNumber(values.evenings, 'evenings', 1);
  const first = wholeNumber(values.seed, 'seed', 0);
  const waitMinutes = wholeNumber(values.wait, 'wait', 0);
  const past = buildHistory(wholeNumber(values.history, 'history', 1));
  const seeds = Array.from({ length: evenings }, (_, i) => first + i);

  const levels: AgentLevel[] = [1, 2, 3];
  const results = new Map(CAUSE_IDS.map((cause) => [
    cause, levels.map((level) => scoreAgent(level, decideByRules, cause, { seeds, past, waitMinutes })),
  ]));

  console.log(`Tickets sent to the right role. ${evenings} evenings per failure, ${past.length} past tickets, ${waitMinutes} minutes to wait for more complaints.\n`);
  printResults(['Agent 1', 'Agent 2', 'Agent 3'], results);
}

try {
  main();
} catch (error) {
  fail(error);
}
