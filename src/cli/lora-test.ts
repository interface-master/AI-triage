import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { AskModel } from '../clerk/agent';
import { pickCases } from '../clerk/cases';
import { buildHistory, type Restaurant } from '../clerk/history';
import { PAST_EVENINGS, PROMPT, TRAINING_EQUIPMENT } from '../clerk/lessons';
import { connectMlx } from '../clerk/mlx';
import { saveAnswers } from '../clerk/saved-answers';
import type { Score } from '../clerk/score';
import { buildCase } from '../clerk/views';
import { CAUSES, type CauseId } from '../sim/causes';
import { askAgent } from './models';
import { fail, wholeNumber } from './options';
import { printResults } from './results';

/** The versions that need the LoRA come last, so the server only has to load it once per restaurant. */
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
      model: { type: 'string', default: 'mlx-community/Qwen3.5-9B-4bit' },
      adapter: { type: 'string', default: 'lora/adapter' },
      cases: { type: 'string', default: '5' },
      url: { type: 'string', default: 'http://localhost:8080' },
      'no-lora': { type: 'boolean', default: false },
    },
  });
  const perFailure = wholeNumber(values.cases, 'cases', 1);
  const versions = VERSIONS.filter(({ lora }) => !(lora && values['no-lora']));
  const plain = open(values.model, values.url);
  const trained = values['no-lora'] ? plain : open(values.model, values.url, values.adapter);

  for (const { title, seed, ...restaurant } of RESTAURANTS) {
    const cases = pickCases(perFailure, seed, restaurant.culprits);
    const past = buildHistory(PAST_EVENINGS, restaurant);
    const results = new Map<CauseId, Score[]>();
    for (const [i, { name, tickets, lora }] of versions.entries()) {
      let done = 0;
      for (const { cause, complaint, records } of cases) {
        const view = buildCase(records, complaint, tickets ? 3 : 2, tickets ? past : undefined);
        const { role } = await askAgent(view, lora ? trained : plain, PROMPT);
        const scores = results.get(cause) ?? versions.map(() => ({ cause, complaints: 0, correct: 0 }));
        results.set(cause, scores);
        scores[i]!.complaints += 1;
        if (role === CAUSES[cause].role) scores[i]!.correct += 1;
        done += 1;
        process.stderr.write(`\r${name}: ${done} of ${cases.length} complaints   `);
      }
      process.stderr.write('\n');
    }
    console.log(`\n=== ${title} (${cases.length} complaints) ===`);
    printResults(versions.map(({ name }) => name), results);
  }
}

/** Every LoRA has its own answers file, named after its contents, so training again never reuses old answers. */
function open(model: string, url: string, adapter?: string): AskModel {
  const weights = adapter && join(adapter, 'adapters.safetensors');
  if (weights && !existsSync(weights)) throw new Error(`There is no LoRA in ${adapter} yet. Train it first, or add --no-lora to test without it.`);
  const version = weights ? `-lora-${createHash('sha256').update(readFileSync(weights)).digest('hex').slice(0, 8)}` : '';
  const file = `answers/mlx-${model.replace(/[/:]/g, '_')}${version}.jsonl`;
  return saveAnswers(connectMlx({ model, url, adapter: adapter && resolve(adapter) }), file);
}

main().catch(fail);
