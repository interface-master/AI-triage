import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AskModel } from './agent';

/**
 * Remembers every answer in a file, so a run that stops part way can carry on later
 * without asking again. Changing the prompt asks again, because the question is new.
 */
export function saveAnswers(ask: AskModel, file: string): AskModel {
  mkdirSync(dirname(file), { recursive: true });
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
  const answers = new Map(lines.map((line) => {
    const { question, text } = JSON.parse(line) as { question: string; text: string };
    return [question, text];
  }));

  return async (prompt, schema) => {
    const question = createHash('sha256').update(JSON.stringify([prompt, schema])).digest('hex');
    const known = answers.get(question);
    if (known !== undefined) return known;
    const text = await ask(prompt, schema);
    answers.set(question, text);
    appendFileSync(file, `${JSON.stringify({ question, prompt, text })}\n`);
    return text;
  };
}
