import { existsSync } from 'node:fs';
import { decideWithAI, UnusableAnswer, type AskModel, type DecideOptions } from '../clerk/agent';
import { connectClaude } from '../clerk/claude';
import { connectGemini } from '../clerk/gemini';
import { connectOllama } from '../clerk/ollama';
import { saveAnswers } from '../clerk/saved-answers';
import type { CaseView } from '../clerk/views';
import type { RoleName } from '../sim/types';

const GEMINI_THINKING = ['minimal', 'low', 'medium', 'high', 'xhigh'];
const CLAUDE_THINKING = ['low', 'medium', 'high', 'xhigh', 'max'];
const LOCAL_THINKING = ['off', 'on', 'low', 'medium', 'high', 'xhigh'];
const NO_ANSWER = 'nobody';

export type Guess = RoleName | typeof NO_ANSWER;

/** Connects to a model by name, and remembers its answers. */
export function openModel(model: string, thinking: string | undefined, requestsPerMinute: number): { name: string; ask: AskModel } {
  if (!/^[\w./:-]+$/.test(model)) throw new Error(`"${model}" is not a model name`);
  // Each setting has its own file, so answers from one are never mistaken for another's.
  const name = thinking ? `${model}-${thinking}` : model;
  return { name, ask: saveAnswers(connect(model, thinking, requestsPerMinute), `answers/${name.replace(/[/:]/g, '_')}.jsonl`) };
}

/** An answer we can't use counts as wrong, instead of stopping the whole run. */
export async function askAgent(view: CaseView, ask: AskModel, options: DecideOptions): Promise<{ role: Guess; reason: string }> {
  try {
    return await decideWithAI(view, ask, options);
  } catch (error) {
    if (error instanceof UnusableAnswer) return { role: NO_ANSWER, reason: error.message };
    throw error;
  }
}

/** Gemini models, and hosted Gemma ones such as gemma-4-31b-it, run at Google, and Claude models at Anthropic. Any other name is a model running on this computer with Ollama. */
function connect(model: string, thinking: string | undefined, requestsPerMinute: number): AskModel {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const google = /^(gemini|gemma)-/.test(model);
  const claude = model.startsWith('claude-');
  const allowed = google ? GEMINI_THINKING : claude ? CLAUDE_THINKING : LOCAL_THINKING;
  if (thinking !== undefined && !allowed.includes(thinking)) throw new Error(`For ${model}, --thinking must be one of: ${allowed.join(', ')}`);

  if (claude) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('Set ANTHROPIC_API_KEY in a file named .env. See .env.example.');
    return connectClaude({ model, thinking });
  }
  if (google) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('Set GEMINI_API_KEY in a file named .env. See .env.example. To see the prompts without a key, use npm run score:ai -- --preview.');
    return connectGemini({ apiKey, model, requestsPerMinute, thinking });
  }
  return connectOllama({ model, thinking, url: process.env.OLLAMA_URL || 'http://localhost:11434' });
}
