import { average, type Score } from '../clerk/score';
import { CAUSE_IDS, CULPRIT_CAUSE_IDS, type CauseId } from '../sim/causes';

/** Prints one row per failure and one column per agent, grouped by whether the logs mislead. */
export function printResults(columns: string[], results: Map<CauseId, Score[]>): void {
  const row = (label: string, cells: string[]): void => console.log(label.padEnd(28) + cells.map((c) => c.padStart(13)).join(''));
  const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;
  const averageRow = (label: string, causes: CauseId[]): void =>
    row(label, columns.map((_, i) => percent(average(causes.map((cause) => (results.get(cause) as Score[])[i] as Score)))));
  const group = (title: string, causes: CauseId[]): void => {
    if (causes.length === 0) return;
    console.log(`\n${title}`);
    for (const cause of causes) {
      const scores = results.get(cause) as Score[];
      row(`  ${cause}`, [...scores.map((s) => percent(s.correct / s.complaints)), String(scores[0]?.complaints)]);
    }
    averageRow('  average', causes);
  };

  const causes = CAUSE_IDS.filter((cause) => results.has(cause));
  row('', [...columns, 'Complaints']);
  group('The logs point at the right role', causes.filter((cause) => !CULPRIT_CAUSE_IDS.includes(cause)));
  group('The logs are quiet, or point at the wrong role', causes.filter((cause) => CULPRIT_CAUSE_IDS.includes(cause)));
  console.log('');
  averageRow('All failures', causes);
}
