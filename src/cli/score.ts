import { parseArgs } from 'node:util';
import { buildHistory } from '../clerk/history';
import { decideByRules } from '../clerk/rules';
import { average, scoreAgent, type Score } from '../clerk/score';
import type { AgentLevel } from '../clerk/views';
import { CAUSE_IDS, CULPRIT_CAUSE_IDS } from '../sim/causes';
import { fail, wholeNumber } from './options';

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

  const row = (label: string, cells: string[]): void => console.log(label.padEnd(28) + cells.map((c) => c.padStart(12)).join(''));
  const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;
  const group = (title: string, causes: typeof CAUSE_IDS): void => {
    console.log(`\n${title}`);
    for (const cause of causes) {
      const scores = results.get(cause) as Score[];
      row(`  ${cause}`, [...scores.map((s) => percent(s.correct / s.complaints)), String(scores[0]?.complaints)]);
    }
    averageRow('  average', causes);
  };
  const averageRow = (label: string, causes: typeof CAUSE_IDS): void =>
    row(label, levels.map((_, i) => percent(average(causes.map((cause) => (results.get(cause) as Score[])[i] as Score)))));

  console.log(`Tickets sent to the right role. ${evenings} evenings per failure, ${past.length} past tickets, ${waitMinutes} minutes to wait for more complaints.\n`);
  row('', ['Agent 1', 'Agent 2', 'Agent 3', 'Complaints']);
  group('The logs point at the right role', CAUSE_IDS.filter((cause) => !CULPRIT_CAUSE_IDS.includes(cause)));
  group('The logs are quiet, or point at the wrong role', CULPRIT_CAUSE_IDS);
  console.log('');
  averageRow('All failures', CAUSE_IDS);
}

try {
  main();
} catch (error) {
  fail(error);
}
