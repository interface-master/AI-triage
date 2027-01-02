import { ROLES, type RoleName } from '../sim/types';
import { checkCauses } from './check-causes';
import { writePrompt, type PromptOptions } from './prompt';
import type { CaseView } from './views';

export interface Answer { reason: string; role: RoleName }
/** Sends a prompt to an AI model and returns JSON text that fits the schema. */
export type AskModel = (prompt: string, schema: object) => Promise<string>;

/** The model replied, but not with a reason and a real role. */
export class UnusableAnswer extends Error {}

/** The reason comes first, so the model thinks before it picks a role. */
export const ANSWER_SCHEMA = {
  type: 'object',
  properties: { reason: { type: 'string' }, role: { type: 'string', enum: ROLES } },
  required: ['reason', 'role'],
  propertyOrdering: ['reason', 'role'],
};

export interface DecideOptions extends Omit<PromptOptions, 'checks'> {
  /** Agent 3 checks each possible cause on its own before it decides. */
  check?: boolean;
}

export async function decideWithAI(view: CaseView, ask: AskModel, { check = false, ...options }: DecideOptions = {}): Promise<Answer> {
  const checks = check && view.tickets ? await checkCauses(view, ask) : undefined;
  return readAnswer(await ask(writePrompt(view, { ...options, checks }), ANSWER_SCHEMA));
}

/** Models can break the rules, so never trust the shape of an answer. */
function readAnswer(text: string): Answer {
  let answer: Partial<Answer> | null;
  try {
    answer = JSON.parse(text) as Partial<Answer> | null;
  } catch {
    throw new UnusableAnswer(`The model's answer was not JSON: ${text.slice(0, 200)}`);
  }
  if (typeof answer?.reason !== 'string' || !ROLES.includes(answer.role as RoleName)) {
    throw new UnusableAnswer(`The model's answer was not usable: ${text.slice(0, 200)}`);
  }
  return { reason: answer.reason, role: answer.role as RoleName };
}
