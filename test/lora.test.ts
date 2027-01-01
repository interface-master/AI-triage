import { buildHistory } from '../src/clerk/history';
import { TRAINING_EQUIPMENT, writeLessons } from '../src/clerk/lessons';
import { connectMlx } from '../src/clerk/mlx';
import { closingNotes, CULPRIT_CAUSE_IDS, culpritOf } from '../src/sim/causes';

describe('a restaurant with different faulty equipment', () => {
  test('has complaints and closing notes about that equipment, not the usual one', () => {
    const past = buildHistory(60, { culprits: { 'pager-fails': 'pager-2', 'supplier-sends-old-stock': 'Harbour' }, firstSeed: 50_000 });
    const notes = past.map(({ resolution, sign }) => `${resolution} ${sign}`).join('\n');
    expect(notes).toMatch(/Pager 2 was not buzzing.*pager-2/);
    expect(notes).toContain('The Harbour delivery');
    expect(notes).not.toMatch(/pager.4|Lakeside/i);
  });

  test('renames the equipment everywhere in the closing notes', () => {
    for (const culprits of TRAINING_EQUIPMENT) {
      for (const cause of CULPRIT_CAUSE_IDS) {
        const { summary, sign } = closingNotes(cause, culprits);
        const usual = new RegExp(culpritOf(cause)!.replace('-', '.'), 'i');
        expect(`${summary} ${sign}`).not.toMatch(usual);
        expect(sign).toContain(culpritOf(cause, culprits));
      }
    }
  });
});

describe('the lessons', () => {
  const lessons = writeLessons(TRAINING_EQUIPMENT.length, 1).map(({ messages }) => ({
    prompt: messages[0].content, ...(JSON.parse(messages[1].content) as { reason: string; role: string }),
  }));

  test('never blame the equipment that is kept back for the test', () => {
    for (const cause of CULPRIT_CAUSE_IDS) {
      for (const culprits of TRAINING_EQUIPMENT) expect(culpritOf(cause, culprits)).not.toBe(culpritOf(cause));
      for (const { reason } of lessons) expect(reason).not.toContain(culpritOf(cause));
    }
  });

  test('only give reasons the model can find in its prompt', () => {
    const quoting = lessons.filter(({ reason }) => reason.includes('says: '));
    expect(quoting.length).toBeGreaterThan(0);
    for (const { prompt, reason } of quoting) {
      const [, used, sign] = /used (\S+), and a similar past ticket says: "(.*)"/.exec(reason)!;
      expect(prompt).toContain(sign);
      expect(prompt.split('# Other complaints tonight')[0]).toContain(used);
    }
  });
});

test('the Mac connection adds the LoRA only when there is one', async () => {
  const sent: Record<string, unknown>[] = [];
  const send = (async (_: string, { body }: { body: string }) => {
    sent.push(JSON.parse(body) as Record<string, unknown>);
    return new Response(JSON.stringify({ choices: [{ message: { content: '```json\n{"role":"grill"}\n```' } }] }));
  }) as unknown as typeof fetch;
  const options = { model: 'qwen', url: 'http://localhost:8080', fetch: send };
  expect(await connectMlx(options)('Who?', { properties: { role: {} } })).toBe('{"role":"grill"}');
  await connectMlx({ ...options, adapter: '/lora' })('Who?', {});
  expect(sent[0]).not.toHaveProperty('adapters');
  expect(sent[1]).toMatchObject({ adapters: '/lora' });
});
