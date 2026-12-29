import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decideWithAI, type AskModel } from '../clerk/agent';
import { pickCases, type TestCase } from '../clerk/cases';
import { connectGemini, DailyLimitReached } from '../clerk/gemini';
import { writePrompt } from '../clerk/prompt';
import { decideByRules } from '../clerk/rules';
import { saveAnswers } from '../clerk/saved-answers';
import type { Score } from '../clerk/score';
import { buildCase } from '../clerk/views';
import { CAUSES, type CauseId } from '../sim/causes';
import type { RoleName } from '../sim/types';
import { fail, wholeNumber } from './options';
import { printResults } from './results';

const THINKING = ['minimal', 'low', 'medium', 'high'];
const COLUMNS = ['Rules 1', 'AI agent 1', 'Rules 2', 'AI agent 2'];

interface Mistake { cause: CauseId; guess: RoleName; reason: string }

/** Scores the AI versions of agents 1 and 2 beside the hand-written rules, on the same complaints. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      cases: { type: 'string', default: '10' },
      seed: { type: 'string', default: '0' },
      model: { type: 'string', default: 'gemini-3.5-flash-lite' },
      'per-minute': { type: 'string', default: '10' },
      thinking: { type: 'string' },
      mistakes: { type: 'boolean', default: false },
      preview: { type: 'boolean', default: false },
    },
  });
  const cases = pickCases(wholeNumber(values.cases, 'cases', 1), wholeNumber(values.seed, 'seed', 0));
  const requestsPerMinute = wholeNumber(values['per-minute'], 'per-minute', 1);
  if (!/^[\w.-]+$/.test(values.model)) throw new Error(`"${values.model}" is not a model name`);
  const { thinking } = values;
  if (thinking !== undefined && !THINKING.includes(thinking)) throw new Error(`--thinking must be ${THINKING.join(', ')}`);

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
  // Each setting has its own file, so answers from one are never mistaken for another's.
  const name = thinking ? `${values.model}-${thinking}` : values.model;
  const ask = saveAnswers(connectGemini({ apiKey, model: values.model, requestsPerMinute, thinking }), `answers/${name}.jsonl`);

  const results = new Map<CauseId, Score[]>();
  const mistakes: Mistake[] = [];
  let done = 0;
  try {
    for (const testCase of cases) {
      const { guesses, reason } = await decideAll(testCase, ask);
      const scores = results.get(testCase.cause) ?? COLUMNS.map(() => ({ cause: testCase.cause, complaints: 0, correct: 0 }));
      results.set(testCase.cause, scores);
      scores.forEach((score, i) => {
        score.complaints += 1;
        if (guesses[i] === CAUSES[testCase.cause].role) score.correct += 1;
      });
      const guess = guesses.at(-1) as RoleName;
      if (guess !== CAUSES[testCase.cause].role) mistakes.push({ cause: testCase.cause, guess, reason });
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
  console.log(`Tickets sent to the right role by ${name}, on ${done} complaints.\n`);
  printResults(COLUMNS, results);
  if (values.mistakes) printMistakes(mistakes);
}

/** Shows who AI agent 2 blamed instead, with one of its reasons for each. */
function printMistakes(mistakes: Mistake[]): void {
  console.log('\nWho AI agent 2 blamed by mistake');
  for (const [cause, missed] of Map.groupBy(mistakes, (mistake) => mistake.cause)) {
    console.log(`\n${cause}, which belongs to ${CAUSES[cause].role}`);
    for (const [guess, same] of Map.groupBy(missed, (mistake) => mistake.guess)) {
      console.log(`  ${same.length} to ${guess}. For example: ${same[0]?.reason}`);
    }
  }
}

async function decideAll({ records, complaint }: TestCase, ask: AskModel): Promise<{ guesses: RoleName[]; reason: string }> {
  const guesses: RoleName[] = [];
  let reason = '';
  for (const level of [1, 2] as const) {
    const view = buildCase(records, complaint, level);
    const answer = await decideWithAI(view, ask);
    guesses.push(decideByRules(view), answer.role);
    reason = answer.reason;
  }
  return { guesses, reason };
}

main().catch(fail);
