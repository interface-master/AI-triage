import { decideWithAI, type Answer } from '../src/clerk/agent';
import { connectOllama } from '../src/clerk/ollama';
import { PROMPT_SETTINGS, type Filing } from './clerk';

/** Only `npm run ui` can reach Ollama. A built page has no way to. */
export const CAN_ASK = import.meta.env.DEV;
export const USUAL_MODEL = 'qwen3.5:9b';

const answers = new Map<string, Promise<Answer>>();

/** Asks a model on this computer the same question the scoring script asks. It gets the agent's view and nothing else. */
export function askLocalModel(model: string, { view }: Filing): Promise<Answer> {
  const key = JSON.stringify([model, view.complaint, view.item, view.logs, view.tickets?.tonight]);
  let answer = answers.get(key);
  if (!answer) {
    answer = decideWithAI(view, connectOllama({ model, url: `${location.origin}/ollama`, thinking: 'off', fetch: (...args) => fetch(...args) }), PROMPT_SETTINGS);
    answers.set(key, answer);
    // A failed question can be asked again.
    answer.catch(() => answers.delete(key));
  }
  return answer;
}
