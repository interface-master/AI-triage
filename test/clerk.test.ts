import { buildHistory } from '../src/clerk/history';
import { decideByRules } from '../src/clerk/rules';
import { average, scoreAgent } from '../src/clerk/score';
import { buildCase } from '../src/clerk/views';
import { CAUSE_IDS, CAUSES, CULPRIT_CAUSE_IDS } from '../src/sim/causes';
import { runEvening } from '../src/sim/restaurant';

const past = buildHistory(60);
const seeds = Array.from({ length: 25 }, (_, i) => i);

describe('what each agent can see', () => {
  const { records } = runEvening({ seed: 2, cause: 'dishwasher-skips-rinse' });
  const complaint = records.complaints[2]!;

  test('agent 1 gets only the complaint and who made the item', () => {
    expect(Object.keys(buildCase(records, complaint, 1, past)).sort()).toEqual(['complaint', 'item']);
  });

  test('agent 2 gets the logs behind its own complaint, but no tickets', () => {
    const view = buildCase(records, complaint, 2, past);
    expect(view.tickets).toBeUndefined();
    expect(view.logs!.events.every((e) => e.orderId === complaint.orderId)).toBe(true);
    expect(view.logs!.tickets.every((t) => t.orderId === complaint.orderId)).toBe(true);
  });

  test('agent 3 also gets past tickets and tonight\'s other complaints, but nothing from the future', () => {
    const view = buildCase(records, complaint, 3, past);
    expect(view.tickets!.past).toBe(past);
    expect(view.tickets!.tonight.length).toBeGreaterThan(0);
    for (const { complaint: other, logs } of view.tickets!.tonight) {
      expect(other.at).toBeLessThanOrEqual(complaint.at);
      for (const event of logs.events) expect(event.at).toBeLessThanOrEqual(complaint.at);
      for (const reading of logs.readings) expect(reading.at).toBeLessThanOrEqual(complaint.at);
    }
  });
});

describe('past tickets', () => {
  test('many went to the wrong role first, and say who really caused it and what gave it away', () => {
    const misfiled = past.filter((t) => t.rejection !== null);
    expect(misfiled.length / past.length).toBeGreaterThan(0.3);
    for (const ticket of misfiled) {
      expect(ticket.firstFiledTo).not.toBe(ticket.solvedBy);
      expect(ticket.rejection).toContain('Not ours');
      expect(ticket.sign).not.toBe('');
    }
  });

  test('a few were closed with the wrong answer, as in real life', () => {
    const lampTickets = past.filter((t) => t.resolution === CAUSES['heat-lamp-fails'].summary);
    const wrong = past.filter((t) => t.resolution === CAUSES['prep-doubles-salt'].summary && !/salty/.test(t.complaint.text));
    expect(lampTickets.length).toBeGreaterThan(0);
    expect(wrong.length / past.length).toBeLessThan(0.03);
  });
});

describe('the hand-written agents', () => {
  const share = (level: 1 | 2 | 3, causes: typeof CAUSE_IDS, waitMinutes = 0): number =>
    average(causes.map((cause) => scoreAgent(level, decideByRules, cause, { seeds, past, waitMinutes })));

  test('improve with each layer of context', () => {
    expect(share(2, CAUSE_IDS)).toBeGreaterThan(share(1, CAUSE_IDS) + 0.15);
    expect(share(3, CAUSE_IDS)).toBeGreaterThan(share(2, CAUSE_IDS) + 0.3);
  });

  test('agent 2 is good when the logs point at the right role', () => {
    expect(share(2, CAUSE_IDS.filter((cause) => !CULPRIT_CAUSE_IDS.includes(cause)))).toBeGreaterThan(0.85);
  });

  test('agent 3 gets better when it can wait for more complaints', () => {
    expect(share(3, CAUSE_IDS, 30)).toBeGreaterThan(share(3, CAUSE_IDS));
  });
});
