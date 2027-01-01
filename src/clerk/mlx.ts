import type { AskModel } from './agent';
import { askForJson, withoutCodeFence } from './json-reply';

const MOST_ANSWER_TOKENS = 1_024;
const TIMEOUT_MS = 20 * 60_000;

export interface MlxOptions {
  model: string;
  url: string;
  /** Full path of the folder with a trained LoRA. Left out, the model answers as it was downloaded. */
  adapter?: string;
  fetch?: typeof fetch;
}

/** Connects to a model served on this Mac with mlx_lm.server, which can add a LoRA to it. */
export function connectMlx({ model, url, adapter, fetch: send = fetch }: MlxOptions): AskModel {
  return async (prompt, schema) => {
    let response: Response;
    try {
      response = await send(`${url}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          ...(adapter && { adapters: adapter }),
          messages: [{ role: 'user', content: askForJson(prompt, schema) }],
          // Always the likeliest answer, so the same question gets the same answer.
          temperature: 0,
          max_tokens: MOST_ANSWER_TOKENS,
          chat_template_kwargs: { enable_thinking: false },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') throw new Error(`${model} took more than ${TIMEOUT_MS / 60_000} minutes on one question.`);
      throw new Error(`Could not reach the model at ${url}. Is mlx_lm.server running?`, { cause: error });
    }
    const body = await response.text();
    if (!response.ok) throw new Error(`mlx_lm.server could not answer: ${body.slice(0, 200)}`);
    const reply = JSON.parse(body) as { choices?: { message?: { content?: string } }[] };
    return withoutCodeFence(reply.choices?.[0]?.message?.content ?? '');
  };
}
