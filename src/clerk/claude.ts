import Anthropic from '@anthropic-ai/sdk';
import type { AskModel } from './agent';

const ATTEMPTS = 3;
/** Room for the model's thinking as well as its answer. */
const MOST_ANSWER_TOKENS = 16_000;

export interface ClaudeOptions {
  model: string;
  /** How hard the model works on an answer. Left out, the model uses its own default. */
  thinking?: string;
  client?: { messages: Pick<Anthropic['messages'], 'create'> };
}

/** Connects to Anthropic's Claude API. The library waits and retries when the API is busy. */
export function connectClaude({ model, thinking, client = new Anthropic() }: ClaudeOptions): AskModel {
  return async (prompt, schema) => {
    // Now and then an answer doesn't fit the schema, so give it another go.
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const reply = await client.messages.create({
        model,
        max_tokens: MOST_ANSWER_TOKENS,
        messages: [{ role: 'user', content: prompt }],
        output_config: {
          format: { type: 'json_schema', schema: plainSchema(schema) },
          ...(thinking && { effort: thinking as Anthropic.OutputConfig['effort'] }),
        },
      });
      const text = reply.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
      if (reply.stop_reason === 'end_turn' && text) return text;
    }
    return ''; // Never answered. That counts as a wrong answer, the same as naming the wrong role.
  };
}

/** Claude refuses Google's "propertyOrdering", and wants extra properties ruled out. */
function plainSchema(schema: object): Record<string, unknown> {
  const { propertyOrdering: _, ...rest } = schema as Record<string, unknown>;
  return { ...rest, additionalProperties: false };
}
