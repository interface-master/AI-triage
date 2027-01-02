/** Local models are not always held to a schema, so ask for it in words. Training examples use the same words. */
export function askForJson(prompt: string, schema: object): string {
  const { properties = {} } = schema as { properties?: object };
  const example = `{${Object.keys(properties).map((name) => `"${name}": "..."`).join(', ')}}`;
  return `${prompt}\n\nReply only with JSON in this form: ${example}`;
}

export const withoutCodeFence = (text: string): string => text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
