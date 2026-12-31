import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decideWithAI, UnusableAnswer, type Answer, type AskModel, type DecideOptions } from '../clerk/agent';
import { pickCases, type TestCase } from '../clerk/cases';
import { possibleCauses, writeCheck } from '../clerk/check-causes';
import { connectGemini, DailyLimitReached } from '../clerk/gemini';
import { buildHistory } from '../clerk/history';
import { decideByLookUp } from '../clerk/look-up';
import { connectOllama } from '../clerk/ollama';
import { writePrompt } from '../clerk/prompt';
import { decideByRules } from '../clerk/rules';
import { saveAnswers } from '../clerk/saved-answers';
import type { Score } from '../clerk/score';
import { decideByCounts } from '../clerk/ticket-counts';
import { buildCase, type AgentLevel, type PastTicket } from '../clerk/views';
import { CAUSES, type CauseId } from '../sim/causes';
import type { RoleName } from '../sim/types';
import { fail, wholeNumber } from './options';
import { printResults } from './results';

const GEMINI_THINKING = ['minimal', 'low', 'medium', 'high'];
const LOCAL_THINKING = ['off', 'on', 'low', 'medium', 'high', 'xhigh'];
const LONGEST_REASON = 400;
const NO_ANSWER = 'nobody';

type Guess = RoleName | typeof NO_ANSWER;
interface Mistake { cause: CauseId; guess: Guess; reason: string }

/** Scores the AI agents beside the hand-written rules, on the same complaints. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      cases: { type: 'string', default: '10' },
      seed: { type: 'string', default: '0' },
      agents: { type: 'string', default: '1,2' },
      history: { type: 'string', default: '200' },
      model: { type: 'string', default: 'gemini-3.5-flash-lite' },
      'per-minute': { type: 'string', default: '10' },
      thinking: { type: 'string' },
      guide: { type: 'boolean', default: false },
      timings: { type: 'boolean', default: false },
      counts: { type: 'boolean', default: false },
      check: { type: 'boolean', default: false },
      mistakes: { type: 'boolean', default: false },
      preview: { type: 'boolean', default: false },
    },
  });
  const cases = pickCases(wholeNumber(values.cases, 'cases', 1), wholeNumber(values.seed, 'seed', 0));
  const requestsPerMinute = wholeNumber(values['per-minute'], 'per-minute', 1);
  const { model, thinking, guide, timings, counts, check } = values;
  if (!/^[\w./:-]+$/.test(model)) throw new Error(`"${model}" is not a model name`);

  const levels = [...new Set(values.agents.split(','))].map(Number) as AgentLevel[];
  if (levels.length === 0 || levels.some((level) => ![1, 2, 3].includes(level))) throw new Error('--agents must be a list such as 1,2 or 3');
  const past = levels.includes(3) ? buildHistory(wholeNumber(values.history, 'history', 1)) : [];
  const columns = levels.flatMap((level) => [`Rules ${level}`, ...(level === 3 ? ['Look-up 3', ...(counts ? ['Counts 3'] : [])] : []), `AI agent ${level}`]);

  if (values.preview) {
    const { records, complaint } = cases[0]!;
    for (const level of levels) {
      const view = buildCase(records, complaint, level, past);
      const cause = check ? possibleCauses(view)[0] : undefined;
      if (cause && view.logs && view.tickets) {
        console.log(`===== One of the checks agent ${level} does first =====\n\n${writeCheck({ complaint, logs: view.logs }, view.tickets.tonight, cause)}\n`);
      }
      console.log(`===== What agent ${level} is asked =====\n\n${writePrompt(view, { guide, timings, counts })}\n`);
    }
    return;
  }

  // Each setting has its own file, so answers from one are never mistaken for another's.
  const name = thinking ? `${model}-${thinking}` : model;
  const ask = saveAnswers(connect(model, thinking, requestsPerMinute), `answers/${name.replace(/[/:]/g, '_')}.jsonl`);

  const results = new Map<CauseId, Score[]>();
  const mistakes: Mistake[] = [];
  const startedAt = Date.now();
  let done = 0;
  try {
    for (const testCase of cases) {
      const { guesses, reason } = await decideAll(testCase, levels, past, ask, { guide, timings, counts, check });
      const scores = results.get(testCase.cause) ?? columns.map(() => ({ cause: testCase.cause, complaints: 0, correct: 0 }));
      results.set(testCase.cause, scores);
      scores.forEach((score, i) => {
        score.complaints += 1;
        if (guesses[i] === CAUSES[testCase.cause].role) score.correct += 1;
      });
      const guess = guesses.at(-1) as Guess;
      if (guess !== CAUSES[testCase.cause].role) mistakes.push({ cause: testCase.cause, guess, reason });
      done += 1;
      const minutesLeft = Math.ceil(((Date.now() - startedAt) / done) * (cases.length - done) / 60_000);
      process.stderr.write(`\r${done} of ${cases.length} complaints, about ${minutesLeft} min left   `);
    }
    process.stderr.write('\n');
  } catch (error) {
    process.stderr.write('\n');
    if (!(error instanceof DailyLimitReached)) throw error;
    console.log(`${error.message} The answers so far are saved, so run the same command tomorrow to finish.\n`);
  }
  if (done === 0) return;
  console.log(`Tickets sent to the right role by ${name}${guide ? ', with the guide to normal running' : ''}${timings ? ', with timings worked out' : ''}${counts ? ', with counts of past tickets' : ''}${check ? ', checking each cause' : ''}, on ${done} complaints.\n`);
  printResults(columns, results);
  if (values.mistakes) printMistakes(mistakes, levels.at(-1) as AgentLevel);
}

/** Gemini models run at Google. Any other name is a model running on this computer with Ollama. */
function connect(model: string, thinking: string | undefined, requestsPerMinute: number): AskModel {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const gemini = model.startsWith('gemini-');
  const allowed = gemini ? GEMINI_THINKING : LOCAL_THINKING;
  if (thinking !== undefined && !allowed.includes(thinking)) throw new Error(`For ${model}, --thinking must be one of: ${allowed.join(', ')}`);
  if (!gemini) return connectOllama({ model, thinking, url: process.env.OLLAMA_URL || 'http://localhost:11434' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('Set GEMINI_API_KEY in a file named .env. See .env.example. To see the prompts without a key, add --preview.');
  return connectGemini({ apiKey, model, requestsPerMinute, thinking });
}

/** Shows who the last AI agent blamed instead, with one of its reasons for each. */
function printMistakes(mistakes: Mistake[], level: AgentLevel): void {
  console.log(`\nWho AI agent ${level} blamed by mistake`);
  for (const [cause, missed] of Map.groupBy(mistakes, (mistake) => mistake.cause)) {
    console.log(`\n${cause}, which belongs to ${CAUSES[cause].role}`);
    for (const [guess, same] of Map.groupBy(missed, (mistake) => mistake.guess)) {
      console.log(`  ${same.length} to ${guess}. For example: ${shorten(same[0]?.reason ?? '')}`);
    }
  }
}

/** Models sometimes ramble for pages. */
function shorten(text: string): string {
  return text.length > LONGEST_REASON ? `${text.slice(0, LONGEST_REASON)}...` : text;
}

async function decideAll(
  { records, complaint }: TestCase, levels: AgentLevel[], past: PastTicket[], ask: AskModel, options: DecideOptions,
): Promise<{ guesses: Guess[]; reason: string }> {
  const guesses: Guess[] = [];
  let reason = '';
  for (const level of levels) {
    const view = buildCase(records, complaint, level, past);
    const answer = await answerOrNobody(decideWithAI(view, ask, options));
    guesses.push(decideByRules(view));
    if (view.logs && view.tickets) {
      const incident = { complaint, logs: view.logs };
      guesses.push(decideByLookUp(incident, past), ...(options.counts ? [decideByCounts(incident, past)] : []));
    }
    guesses.push(answer.role);
    reason = answer.reason;
  }
  return { guesses, reason };
}

/** An answer we can't use counts as wrong, instead of stopping the whole run. */
async function answerOrNobody(answer: Promise<Answer>): Promise<{ role: Guess; reason: string }> {
  try {
    return await answer;
  } catch (error) {
    if (error instanceof UnusableAnswer) return { role: NO_ANSWER, reason: error.message };
    throw error;
  }
}

main().catch(fail);
