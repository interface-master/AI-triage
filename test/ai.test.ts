import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decideWithAI, UnusableAnswer } from '../src/clerk/agent';
import { possibleCauses } from '../src/clerk/check-causes';
import { pickCases } from '../src/clerk/cases';
import { connectClaude } from '../src/clerk/claude';
import { connectGemini, DailyLimitReached } from '../src/clerk/gemini';
import { buildHistory } from '../src/clerk/history';
import { decideByLookUp, findSimilar } from '../src/clerk/look-up';
import { NORMAL_GUIDE } from '../src/clerk/normal-guide';
import { connectOllama } from '../src/clerk/ollama';
import { writePrompt } from '../src/clerk/prompt';
import { saveAnswers } from '../src/clerk/saved-answers';
import { describeTimings } from '../src/clerk/timings';
import { countPastTickets, decideByCounts } from '../src/clerk/ticket-counts';
import { buildCase } from '../src/clerk/views';
import { CAUSE_IDS, CAUSES, culpritOf } from '../src/sim/causes';
import { runEvening } from '../src/sim/restaurant';

const cases = pickCases(3, 0);
const view = (level: 1 | 2) => buildCase(cases[0]!.records, cases[0]!.complaint, level);

describe('the test cases', () => {
  test('cover every failure equally, and any early stop covers them evenly', () => {
    expect(cases).toHaveLength(CAUSE_IDS.length * 3);
    expect(cases.slice(0, CAUSE_IDS.length).map((c) => c.cause)).toEqual(CAUSE_IDS);
  });
});

describe('the prompts', () => {
  test('agent 1 is not told anything from the logs', () => {
    for (const { records, complaint } of cases) {
      const prompt = writePrompt(buildCase(records, complaint, 1));
      expect(prompt).toContain(complaint.text);
      expect(prompt).not.toMatch(/# Logs|terminal-\d|pager-\d|burner-\d|tub-|washer-\d|shelf-\d/);
    }
  });

  test('agent 2 is shown the faulty equipment, but not that it is faulty', () => {
    for (const { records, complaint, cause } of cases) {
      const prompt = writePrompt(buildCase(records, complaint, 2));
      const culprit = culpritOf(cause);
      if (culprit) expect(prompt).toContain(culprit);
      expect(prompt).not.toContain(CAUSES[cause].summary);
      expect(prompt).not.toContain(CAUSES[cause].sign);
      expect(prompt).not.toContain(cause);
    }
  });
});

describe('the guide to normal running', () => {
  test('is left out unless asked for, and is the only change to the prompt', () => {
    for (const level of [1, 2] as const) {
      expect(writePrompt(view(level))).not.toContain(NORMAL_GUIDE);
      expect(writePrompt(view(level), { guide: true }).replace(`${NORMAL_GUIDE}\n\n`, '')).toBe(writePrompt(view(level)));
    }
  });

  test('gives no hint about the failures we inject', () => {
    expect(NORMAL_GUIDE).not.toMatch(/terminal|pager|burner|tub|washer|shelf|supplier|salt|rinse|broken|fail/i);
  });

  test('is true on a calm evening', () => {
    const waits = { called: [] as number[], pickedUp: [] as number[], delivered: [] as number[] };
    for (let seed = 500; seed < 520; seed++) {
      const { records } = runEvening({ seed });
      for (const { equipment, celsius } of records.readings) {
        const [low, high] = equipment === 'heat lamp' ? [58, 63] : [2, 4];
        expect(Math.round(celsius)).toBeGreaterThanOrEqual(low!);
        expect(Math.round(celsius)).toBeLessThanOrEqual(high!);
      }
      for (const course of Map.groupBy(records.events.filter((e) => e.course), (e) => `${e.orderId} ${e.course}`).values()) {
        const at = (name: string): number => Math.max(...course.filter((e) => e.event === name).map((e) => e.at));
        waits.called.push(at('called') - at('finished'));
        waits.pickedUp.push(at('picked-up') - at('called'));
        waits.delivered.push(at('delivered') - at('picked-up'));
      }
    }
    // An order still open at closing time has no such step, which gives -Infinity or NaN.
    const longest = (list: number[]): number => Math.max(...list.filter(Number.isFinite));
    expect(longest(waits.called)).toBeLessThanOrEqual(1);
    expect(longest(waits.pickedUp)).toBeLessThanOrEqual(2);
    expect(longest(waits.delivered)).toBeLessThanOrEqual(1);
  });
});

describe('the timings', () => {
  const late = cases.find((c) => c.cause === 'saute-runs-late')!;
  const logs = buildCase(late.records, late.complaint, 2).logs!;

  test('measure each step', () => {
    const soup = logs.tickets.find((t) => t.station === 'saute')!;
    const text = describeTimings({
      ...logs,
      events: [
        { role: 'saute', event: 'finished', at: soup.dueAt + 14, componentId: soup.componentId, table: 1, orderId: 1, course: 'starter' },
        { role: 'expediter', event: 'called', at: soup.dueAt + 15, componentId: null, table: 1, orderId: 1, course: 'starter' },
        { role: 'waiter', event: 'delivered', at: soup.dueAt + 20, componentId: null, table: 1, orderId: 1, course: 'starter' },
      ],
    });
    expect(text).toContain('(saute): finished 14 minutes after it was due');
    expect(text).toContain('to the call: 1 minute\n');
    expect(text).toContain('to the pickup: not on record');
    expect(text).toContain('finish time not on record');
  });

  test('are given only to agent 2, and are left out unless asked for', () => {
    expect(writePrompt(view(1), { timings: true })).toBe(writePrompt(view(1)));
    expect(writePrompt(view(2))).not.toContain('# Time taken');
    expect(writePrompt(view(2), { timings: true })).toContain('# Time taken');
  });
});

describe('agent 3', () => {
  const past = buildHistory(60);
  const incidentOf = ({ records, complaint }: (typeof cases)[number]) => ({ complaint, logs: buildCase(records, complaint, 2).logs! });
  const promptOf = ({ records, complaint }: (typeof cases)[number]) => writePrompt(buildCase(records, complaint, 3, past));

  test('is shown similar tickets with the wrong turns and what gave them away', () => {
    const prompts = cases.map(promptOf);
    for (const prompt of prompts) expect(prompt.match(/What gave it away:/g)).toHaveLength(8);
    expect(prompts.some((prompt) => prompt.includes('Their reply: "Not ours.'))).toBe(true);
  });

  test('is shown other complaints from tonight, but never their causes', () => {
    const busy = pickCases(3, 50).map((c) => promptOf(c).split('# Other complaints tonight')[1]!.split('# Similar tickets')[0]!);
    expect(busy.some((text) => text.includes('Finishing times:'))).toBe(true);
    for (const text of busy) expect(text).not.toMatch(/Solved by|gave it away/);
  });

  test('gets tickets chosen without looking at the answer', () => {
    const hidden = past.map((ticket) => ({ ...ticket, solvedBy: 'host' as const, resolution: '', sign: '', rejection: null }));
    for (const testCase of cases.slice(0, 13)) {
      const ids = (list: typeof past) => findSimilar(incidentOf(testCase), list).map((ticket) => ticket.complaint);
      expect(ids(hidden)).toEqual(ids(past));
    }
  });

  test('usually finds at least one ticket with the right answer, but copying the most common one is not enough', () => {
    const found = cases.filter((c) => findSimilar(incidentOf(c), past).some((ticket) => ticket.solvedBy === CAUSES[c.cause].role));
    expect(found.length / cases.length).toBeGreaterThan(0.85);
    const copied = cases.filter((c) => decideByLookUp(incidentOf(c), past) === CAUSES[c.cause].role);
    expect(copied.length).toBeLessThan(found.length);
  });
});

describe('the ticket counts', () => {
  const past = buildHistory(200);
  const pager = pickCases(1, 0).find((c) => c.cause === 'pager-fails')!;
  const incident = { complaint: pager.complaint, logs: buildCase(pager.records, pager.complaint, 2).logs! };

  test('show that one pager stands out, using the full history', () => {
    const counts = countPastTickets(incident, past);
    const share = (label: string): number => {
      const row = counts.find((c) => c.label === label)!;
      return (new Map(row.solvedBy).get('maintenance') ?? 0) / row.total;
    };
    expect(counts[0]!.total).toBeGreaterThan(50);
    expect(share('Those using pager-4')).toBeGreaterThan(share('All of them') + 0.2);
  });

  test('are given only to agent 3, and are left out unless asked for', () => {
    const heading = '# How every similar past ticket was solved';
    const agent3 = buildCase(pager.records, pager.complaint, 3, past);
    expect(writePrompt(view(2), { counts: true })).toBe(writePrompt(view(2)));
    expect(writePrompt(agent3)).not.toContain(heading);
    expect(writePrompt(agent3, { counts: true })).toContain(heading);
  });

  test('give an answer even with no history', () => {
    expect(decideByCounts(incident, [])).toBe(incident.logs.item.station);
  });
});

describe('checking each cause first', () => {
  const past = buildHistory(60);
  const busy = pickCases(3, 50).at(-1)!;
  const case3 = buildCase(busy.records, busy.complaint, 3, past);
  const causes = possibleCauses(case3);
  const answer = '{"reason":"x","role":"waiter"}';

  test('asks about every cause once, then decides with the notes', async () => {
    const asked: string[] = [];
    const ask = async (prompt: string, schema: object) => {
      asked.push(prompt);
      return 'evidence' in (schema as { properties: object }).properties ? '{"evidence":"All used tub-B.","fits":"yes"}' : answer;
    };
    await decideWithAI(case3, ask, { check: true });
    expect(new Set(causes.map((c) => c.resolution)).size).toBe(causes.length);
    expect(causes.reduce((total, c) => total + c.tickets, 0)).toBe(8);
    expect(asked).toHaveLength(causes.length + 1);
    causes.forEach((cause, i) => expect(asked[i]).toContain(cause.sign));
    expect(asked.at(-1)!.match(/Does it fit\? yes\. All used tub-B\./g)).toHaveLength(causes.length);
  });

  test('carries on when a check is unreadable', async () => {
    const ask = async (_prompt: string, schema: object) => ('role' in (schema as { properties: object }).properties ? answer : 'dunno');
    await expect(decideWithAI(case3, ask, { check: true })).resolves.toMatchObject({ role: 'waiter' });
  });

  test('changes nothing for agents without tickets', async () => {
    const ask = jest.fn(async () => answer);
    await decideWithAI(view(2), ask, { check: true });
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('reading the answer', () => {
  test('accepts a known role with a reason', async () => {
    await expect(decideWithAI(view(1), async () => '{"reason":"It was slow.","role":"waiter"}')).resolves.toEqual({ reason: 'It was slow.', role: 'waiter' });
  });

  test.each(['{"reason":"x","role":"chef"}', '{"role":"waiter"}', 'null', 'waiter'])('refuses %s', async (text) => {
    await expect(decideWithAI(view(1), async () => text)).rejects.toThrow(/answer was not/);
  });
});

describe('saved answers', () => {
  test('are reused after a restart, and only for the same question', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'answers-'));
    try {
      const file = join(folder, 'model.jsonl');
      const model = jest.fn(async (prompt: string) => `answer to ${prompt}`);
      await saveAnswers(model, file)('one', {});
      const restarted = saveAnswers(model, file);
      expect(await restarted('one', {})).toBe('answer to one');
      expect(await restarted('two', {})).toBe('answer to two');
      expect(model).toHaveBeenCalledTimes(2);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

describe('the Gemini connection', () => {
  const good = (): Response => Response.json({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: '{}' }] } }] });
  const limited = (quotaId: string): Response =>
    Response.json({ error: { message: 'Slow down', details: [{ violations: [{ quotaId }] }, { retryDelay: '7s' }] } }, { status: 429 });
  const connect = (...replies: Response[]) => {
    const send = jest.fn(async () => replies.shift() as Response);
    const sleep = jest.fn(async () => {});
    return { send, sleep, ask: connectGemini({ apiKey: 'key', model: 'm', requestsPerMinute: 60_000, fetch: send as unknown as typeof fetch, sleep }) };
  };

  test('returns the answer without the model\'s thoughts', async () => {
    await expect(connect(good()).ask('hello', {})).resolves.toBe('{}');
  });

  test('waits as long as it is told to, then tries again', async () => {
    const { ask, send, sleep } = connect(limited('PerMinute'), good());
    await expect(ask('hello', {})).resolves.toBe('{}');
    expect(sleep).toHaveBeenCalledWith(7000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  test('sends the thinking level only when one is chosen', async () => {
    const bodies: string[] = [];
    const send = (async (_url: string, init: RequestInit) => { bodies.push(String(init.body)); return good(); }) as unknown as typeof fetch;
    const base = { apiKey: 'key', model: 'm', requestsPerMinute: 60_000, fetch: send, sleep: async () => {} };
    await connectGemini(base)('hello', {});
    await connectGemini({ ...base, thinking: 'high' })('hello', {});
    expect(bodies[0]).not.toContain('thinkingConfig');
    expect(JSON.parse(bodies[1]!).generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'high' });
  });

  test('stops at the daily limit', async () => {
    const { ask, send } = connect(limited('RequestsPerDay-FreeTier'));
    await expect(ask('hello', {})).rejects.toThrow(DailyLimitReached);
    expect(send).toHaveBeenCalledTimes(1);
  });

  test('does not retry a bad key', async () => {
    const { ask, send } = connect(Response.json({ error: { message: 'API key not valid' } }, { status: 400 }));
    await expect(ask('hello', {})).rejects.toThrow('API key not valid');
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('the Claude connection', () => {
  const schema = { type: 'object', properties: {}, propertyOrdering: ['role'] };
  const reply = (stop_reason: string, text: string) => ({ stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] });
  const connect = (...replies: object[]) => {
    const create = jest.fn();
    replies.forEach((value) => create.mockResolvedValueOnce(value));
    return { create, ask: connectClaude({ model: 'claude-m', thinking: 'high', client: { messages: { create } } as never }) };
  };

  it('returns the answer without the thinking, and sends a schema Claude accepts', async () => {
    const { create, ask } = connect(reply('end_turn', '{}'));
    expect(await ask('hello', schema)).toBe('{}');
    expect(create.mock.calls[0][0].output_config).toEqual({
      effort: 'high', format: { type: 'json_schema', schema: { type: 'object', properties: {}, additionalProperties: false } },
    });
  });

  it('asks again when an answer is cut off or breaks the schema, then gives up', async () => {
    const bad = reply('schema_enforcement_failed', '{');
    expect(await connect(bad, reply('end_turn', '{}')).ask('hello', schema)).toBe('{}');
    expect(await connect(bad, bad, bad).ask('hello', schema)).toBe('');
  });
});

describe('the local model connection', () => {
  const reply = (...parts: string[]): Response =>
    new Response([...parts.map((content) => JSON.stringify({ message: { content } })), '{"done":true}'].join('\n'));
  const connect = (thinking: string | undefined, ...replies: Response[]) => {
    const send = jest.fn(async (_url: string, _init: RequestInit) => replies.shift() as Response);
    const ask = connectOllama({ model: 'qwen', url: 'http://localhost:11434', thinking, fetch: send as unknown as typeof fetch });
    return { ask, sent: (i: number) => JSON.parse(String(send.mock.calls[i]![1].body)), send };
  };

  test('joins an answer that arrives in pieces, and removes a code fence', async () => {
    await expect(connect(undefined, reply('```json\n{"a"', ':1}\n```')).ask('hello', {})).resolves.toBe('{"a":1}');
  });

  test.each([['off', false], ['on', true], ['low', 'low'], [undefined, undefined]])('sends thinking "%s" as %s', async (thinking, expected) => {
    const { ask, sent } = connect(thinking, reply('{}'));
    await ask('hello', {});
    expect(sent(0).think).toBe(expected);
  });

  test('asks for the fields in the schema by name', async () => {
    const { ask, sent } = connect(undefined, reply('{}'));
    await ask('hello', { properties: { reason: {}, role: {} } });
    expect(sent(0).messages[0].content).toBe('hello\n\nReply only with JSON in this form: {"reason": "...", "role": "..."}');
  });

  test('asks again with a new seed when the model thinks but does not answer', async () => {
    const { ask, sent } = connect('on', reply(''), reply('{}'));
    await expect(ask('hello', {})).resolves.toBe('{}');
    expect([sent(0).options.seed, sent(1).options.seed]).toEqual([0, 1]);
  });

  test('gives up after three tries, which counts as a wrong answer', async () => {
    const { ask, send } = connect('on', reply(''), reply(''), reply(''));
    await expect(ask('hello', {})).resolves.toBe('');
    expect(send).toHaveBeenCalledTimes(3);
    await expect(decideWithAI(view(1), async () => '')).rejects.toThrow(UnusableAnswer);
  });

  test('says how to fix a missing model, or Ollama not running', async () => {
    await expect(connect('on', Response.json({ error: 'not found' }, { status: 404 })).ask('hello', {})).rejects.toThrow('ollama pull qwen');
    const refused = connectOllama({ model: 'qwen', url: 'http://localhost:1' });
    await expect(refused('hello', {})).rejects.toThrow('Is it running?');
  });

  test('reports an error that arrives part way through', async () => {
    await expect(connect('on', new Response('{"message":{"content":"{"}}\n{"error":"out of memory"}')).ask('hello', {})).rejects.toThrow('out of memory');
  });
});
