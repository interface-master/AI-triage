import { parseArgs } from 'node:util';
import { pickCases } from '../clerk/cases';
import { buildHistory, buildNewHistory } from '../clerk/history';
import { MANY_SOLVED, PAST_EVENINGS, PROMPT } from '../clerk/lessons';
import { decideByLookUp } from '../clerk/look-up';
import { decideByRules } from '../clerk/rules';
import { buildCase } from '../clerk/views';
import { CAUSES, NEW_CAUSE_IDS, type CauseId } from '../sim/causes';
import { askAgent, openModel, type Guess } from './models';
import { fail, wholeNumber } from './options';
import { printResults } from './results';

/** New nights that no other run uses. */
const SEED = 7000;
const FEW_SOLVED = 3;
const STAGES = [
  { title: 'Brand new: no past ticket is about it', solved: 0 },
  { title: `After ${FEW_SOLVED} solved tickets for each new failure`, solved: FEW_SOLVED },
  { title: `After ${MANY_SOLVED} solved tickets for each new failure`, solved: MANY_SOLVED },
];

/** Tests failures the restaurant has never had, before and after people have solved some. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      model: { type: 'string', default: 'qwen-new' },
      lora: { type: 'string', default: 'qwen-clerk' },
      thinking: { type: 'string', default: 'off' },
      cases: { type: 'string', default: '10' },
      'no-lora': { type: 'boolean', default: false },
      'no-ai': { type: 'boolean', default: false },
    },
  });
  const cases = pickCases(wholeNumber(values.cases, 'cases', 1), SEED, {}, NEW_CAUSE_IDS);
  const usual = buildHistory(PAST_EVENINGS);
  const histories = STAGES.map(({ solved }) => [...usual, ...buildNewHistory(solved)]);
  const models = values['no-ai'] ? [] : [
    { name: 'RAG', model: values.model },
    ...(values['no-lora'] ? [] : [{ name: 'RAG + LoRA', model: values.lora }]),
  ];

  // One model answers every stage before the next one starts, so Ollama only has to swap once.
  const guesses = new Map<string, Guess[][]>();
  for (const { name, model } of models) {
    const { ask } = openModel(model, values.thinking, 1);
    const byStage: Guess[][] = [];
    for (const [stage, past] of histories.entries()) {
      const roles: Guess[] = [];
      for (const { complaint, records } of cases) {
        roles.push((await askAgent(buildCase(records, complaint, 3, past), ask, PROMPT)).role);
        process.stderr.write(`\r${name}, stage ${stage + 1} of ${STAGES.length}: ${roles.length} of ${cases.length} complaints   `);
      }
      process.stderr.write('\n');
      byStage.push(roles);
    }
    guesses.set(name, byStage);
  }

  for (const [stage, { title }] of STAGES.entries()) {
    const past = histories[stage]!;
    const columns = [
      ...[...guesses].map(([name, byStage]) => ({ name, roles: byStage[stage]! })),
      { name: 'Look-up', roles: cases.map(({ complaint, records }) => decideByLookUp({ complaint, logs: buildCase(records, complaint, 2).logs! }, past)) },
      { name: 'Rules', roles: cases.map(({ complaint, records }) => decideByRules(buildCase(records, complaint, 3, past))) },
    ];
    const score = (cause: CauseId, roles: Guess[]) => {
      const mine = roles.filter((_, i) => cases[i]!.cause === cause);
      return { cause, complaints: mine.length, correct: mine.filter((role) => role === CAUSES[cause].role).length };
    };
    console.log(`\n=== ${title} (${cases.length} complaints) ===`);
    printResults(columns.map(({ name }) => name), new Map(NEW_CAUSE_IDS.map((cause) => [cause, columns.map(({ roles }) => score(cause, roles))])));
  }
}

main().catch(fail);
