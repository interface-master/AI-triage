import type { AskModel } from './agent';

const ATTEMPTS = 3;
/** Room for the logs, the model's thinking and its answer. Ollama cuts off the start of longer prompts without saying so. */
const CONTEXT_TOKENS = 16_384;
const MOST_ANSWER_TOKENS = 8_192;
const TIMEOUT_MS = 20 * 60_000;

export interface OllamaOptions {
  model: string;
  url: string;
  /** "off", "on", or a level the model supports. Left out, the model uses its own default. */
  thinking?: string;
  fetch?: typeof fetch;
}

interface OllamaChunk { message?: { content?: string }; error?: string }

/** Connects to a model running on this computer with Ollama. There are no limits, and nothing leaves the machine. */
export function connectOllama({ model, url, thinking, fetch: send = fetch }: OllamaOptions): AskModel {
  const think = thinking === 'on' ? true : thinking === 'off' ? false : thinking;

  return async (prompt, schema) => {
    // Small models sometimes think and then forget to answer, so give them another go.
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      let response: Response;
      try {
        response = await send(`${url}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model,
            // Not every local model is held to the schema, so ask for it in words too.
            messages: [{ role: 'user', content: `${prompt}\n\nReply only with JSON in this form: ${exampleOf(schema)}` }],
            format: schema,
            ...(think !== undefined && { think }),
            // Streaming keeps the connection alive while a slow model thinks.
            stream: true,
            // A fixed seed means the same question gets the same answer.
            options: { seed: attempt, num_ctx: CONTEXT_TOKENS, num_predict: MOST_ANSWER_TOKENS },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'TimeoutError') throw tooSlow(model);
        throw new Error(`Could not reach Ollama at ${url}. Is it running?`, { cause: error });
      }
      const chunks = await readChunks(response, model);
      const problem = chunks.find((chunk) => chunk.error)?.error;
      if (response.status === 404) throw new Error(`Ollama does not have ${model} yet. Run: ollama pull ${model}`);
      if (!response.ok || problem) throw new Error(`Ollama could not answer: ${problem ?? response.statusText}`);

      const text = withoutCodeFence(chunks.map((chunk) => chunk.message?.content ?? '').join(''));
      if (text) return text;
    }
    return ''; // Never answered. That counts as a wrong answer, the same as naming the wrong role.
  };
}

async function readChunks(response: Response, model: string): Promise<OllamaChunk[]> {
  let body: string;
  try {
    body = await response.text();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') throw tooSlow(model);
    throw new Error('Ollama stopped part way through an answer. It may have run out of memory.', { cause: error });
  }
  try {
    return body.split('\n').filter(Boolean).map((line) => JSON.parse(line) as OllamaChunk);
  } catch {
    return [{ error: body.slice(0, 200) }];
  }
}

function exampleOf(schema: object): string {
  const { properties = {} } = schema as { properties?: object };
  return `{${Object.keys(properties).map((name) => `"${name}": "..."`).join(', ')}}`;
}

const tooSlow = (model: string): Error => new Error(`${model} took more than ${TIMEOUT_MS / 60_000} minutes on one question. Try a smaller model or --thinking off.`);
const withoutCodeFence = (text: string): string => text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
