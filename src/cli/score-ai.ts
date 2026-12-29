import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decideWithAI, type AskModel } from '../clerk/agent';
import { pickCases } from '../clerk/cases';
import { connectGemini, DailyLimitReached } from '../clerk/gemini';
import { writePrompt } from '../clerk/prompt';
import { decideByRules } from '../clerk/rules';
import { saveAnswers } from '../clerk/saved-answers';
import type { Score } from '../clerk/score';
import { buildCase } from '../clerk/views';
import { CAUSES, type CauseId } from '../sim/causes';
import { fail, wholeNumber } from './options';
import { printResults } from './results';

const COLUMNS = ['Rules 1', 'AI agent 1', 'Rules 2', 'AI agent 2'];

/** Scores the AI versions of agents 1 and 2 beside the hand-written rules, on the same complaints. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      cases: { type: 'string', default: '10' },
      seed: { type: 'string', default: '0' },
      model: { type: 'string', default: 'gemini-3.5-flash-lite' },
      'per-minute': { type: 'string', default: '10' },
      preview: { type: 'boolean', default: false },
    },
  });
  const cases = pickCases(wholeNumber(values.cases, 'cases', 1), wholeNumber(values.seed, 'seed', 0));
  const requestsPerMinute = wholeNumber(values['per-minute'], 'per-minute', 1);
  if (!/^[\w.-]+$/.test(values.model)) throw new Error(`"${values.model}" is not a model name`);

  if (values.preview) {
    const { records, complaint } = cases[0]!;
    for (const level of [1, 2] as const) {
      console.log(`===== What agent ${level} is asked =====\n\n${writePrompt(buildCase(records, complaint, level))}\n`);
    }
    return;
  }

  if (existsSync('.env')) process.loadEnvFile('.env');
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('Set GEMINI_API_KEY in a file named .env. See .env.example. To see the prompts without a key, add --preview.');
  const ask = saveAnswers(connectGemini({ apiKey, model: values.model, requestsPerMinute }), `answers/${values.model}.jsonl`);

  const results = new Map<CauseId, Score[]>();
  let done = 0;
  try {
    for (const testCase of cases) {
      const guesses = await decideAll(testCase, ask);
      const scores = results.get(testCase.cause) ?? COLUMNS.map(() => ({ cause: testCase.cause, complaints: 0, correct: 0 }));
      results.set(testCase.cause, scores);
      scores.forEach((score, i) => {
        score.complaints += 1;
        if (guesses[i] === CAUSES[testCase.cause].role) score.correct += 1;
      });
      done += 1;
      process.stderr.write(`\r${done} of ${cases.length} complaints`);
    }
    process.stderr.write('\n');
  } catch (error) {
    process.stderr.write('\n');
    if (!(error instanceof DailyLimitReached)) throw error;
    console.log(`${error.message} The answers so far are saved, so run the same command tomorrow to finish.\n`);
  }
  if (done === 0) return;
  console.log(`Tickets sent to the right role by ${values.model}, on ${done} complaints.\n`);
  printResults(COLUMNS, results);
}

async function decideAll({ records, complaint }: ReturnType<typeof pickCases>[number], ask: AskModel): Promise<string[]> {
  const guesses: string[] = [];
  for (const level of [1, 2] as const) {
    const view = buildCase(records, complaint, level);
    guesses.push(decideByRules(view), (await decideWithAI(view, ask)).role);
  }
  return guesses;
}

main().catch(fail);
