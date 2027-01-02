import type { AskModel } from './agent';

const ATTEMPTS = 6;
/** The larger models can think for minutes. */
const TIMEOUT_MS = 5 * 60_000;

/** The free allowance for today is used up. */
export class DailyLimitReached extends Error {}

export interface GeminiOptions {
  apiKey: string;
  model: string;
  /** Free keys allow only a few requests a minute. */
  requestsPerMinute: number;
  /** How long the model may think before it answers. Left out, the model uses its own default. */
  thinking?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

interface GeminiReply {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
}
interface GeminiError { error?: { message?: string; details?: { retryDelay?: string; violations?: { quotaId?: string }[] }[] } }

/** Connects to Google's Gemini API, keeping under the limit and retrying when it is busy. */
export function connectGemini(options: GeminiOptions): AskModel {
  const { apiKey, model, requestsPerMinute, thinking, fetch: send = fetch, sleep = pause } = options;
  const gap = 60_000 / requestsPerMinute;
  let nextAt = 0;

  return async (prompt, schema) => {
    let problem = '';
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const wait = nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      nextAt = Date.now() + gap;

      let response: Response;
      try {
        response = await send(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json', responseJsonSchema: schema,
              ...(thinking && { thinkingConfig: { thinkingLevel: thinking } }),
            },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
        await sleep(backoff(attempt));
        continue;
      }

      if (response.ok) return textFrom((await response.json()) as GeminiReply);

      const { error } = (await response.json().catch(() => ({}))) as GeminiError;
      problem = `${response.status} ${error?.message ?? response.statusText}`;
      if (response.status !== 429 && response.status < 500) break;
      if (error?.details?.some((detail) => detail.violations?.some(({ quotaId }) => quotaId?.includes('PerDay')))) {
        throw new DailyLimitReached(`Today's allowance for ${model} is used up.`);
      }
      const asked = Number.parseFloat(error?.details?.find((detail) => detail.retryDelay)?.retryDelay ?? '');
      await sleep(Number.isNaN(asked) ? backoff(attempt) : asked * 1000);
    }
    throw new Error(`Gemini did not answer: ${problem}`);
  };
}

function textFrom(reply: GeminiReply): string {
  const candidate = reply.candidates?.[0];
  const text = candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('');
  if (!text) throw new Error(`Gemini sent an empty answer (${candidate?.finishReason ?? 'no reason given'})`);
  return text;
}

const backoff = (attempt: number): number => 2 ** attempt * 1000;
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
