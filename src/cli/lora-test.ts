import { parseArgs } from 'node:util';
import { pickCases } from '../clerk/cases';
import { buildHistory, type Restaurant } from '../clerk/history';
import { PAST_EVENINGS, PROMPT, TRAINING_EQUIPMENT } from '../clerk/lessons';
import type { Score } from '../clerk/score';
import { buildCase } from '../clerk/views';
import { CAUSES, type CauseId } from '../sim/causes';
import { askAgent, openModel } from './models';
import { fail, searchNamed, wholeNumber } from './options';
import { printResults } from './results';

/** The versions that need the LoRA come last, so Ollama only has to swap models once per restaurant. */
const VERSIONS = [
  { name: 'Alone', tickets: false, lora: false },
  { name: 'RAG', tickets: true, lora: false },
  { name: 'LoRA', tickets: false, lora: true },
  { name: 'RAG + LoRA', tickets: true, lora: true },
];

/** Both are new nights. They differ in whether the LoRA ever saw that equipment break. */
const RESTAURANTS: (Restaurant & { title: string; seed: number })[] = [
  { title: 'Equipment it saw break in training', seed: 6000, culprits: TRAINING_EQUIPMENT[0], firstSeed: 1_200_000_000 },
  { title: 'Equipment it never saw break, such as pager-4', seed: 2000 },
];

/** Compares one model alone, with past tickets (RAG), with a LoRA, and with both. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      model: { type: 'string', default: 'qwen3.5:9b' },
      lora: { type: 'string', default: 'qwen-clerk' },
      thinking: { type: 'string', default: 'off' },
      cases: { type: 'string', default: '10' },
      search: { type: 'string', default: 'usual' },
      'no-lora': { type: 'boolean', default: false },
    },
  });
  const search = searchNamed(values.search);
  const perFailure = wholeNumber(values.cases, 'cases', 1);
  const versions = VERSIONS.filter(({ lora }) => !(lora && values['no-lora']));
  // The same connection as every other run, so answers already saved for the plain model are used again.
  const open = (model: string) => openModel(model, values.thinking, 1).ask;
  const plain = open(values.model);
  const trained = open(values.lora);

  for (const { title, seed, ...restaurant } of RESTAURANTS) {
    const cases = pickCases(perFailure, seed, restaurant.culprits);
    const past = buildHistory(PAST_EVENINGS, restaurant);
    const results = new Map<CauseId, Score[]>();
    for (const [i, { name, tickets, lora }] of versions.entries()) {
      let done = 0;
      for (const { cause, complaint, records } of cases) {
        const view = buildCase(records, complaint, tickets ? 3 : 2, tickets ? past : undefined);
        const { role } = await askAgent(view, lora ? trained : plain, { ...PROMPT, search });
        const scores = results.get(cause) ?? versions.map(() => ({ cause, complaints: 0, correct: 0 }));
        results.set(cause, scores);
        scores[i]!.complaints += 1;
        if (role === CAUSES[cause].role) scores[i]!.correct += 1;
        done += 1;
        process.stderr.write(`\r${name}: ${done} of ${cases.length} complaints   `);
      }
      process.stderr.write('\n');
    }
    console.log(`\n=== ${title} (${cases.length} complaints, ${search} search) ===`);
    printResults(versions.map(({ name }) => name), results);
  }
}

main().catch(fail);
