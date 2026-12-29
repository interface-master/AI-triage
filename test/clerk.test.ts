import { decideByRules } from '../src/clerk/rules';
import { average, scoreAgent } from '../src/clerk/score';
import { buildCase } from '../src/clerk/views';
import { CAUSE_IDS } from '../src/sim/causes';
import { runEvening } from '../src/sim/restaurant';

describe('what each agent can see', () => {
  const { records } = runEvening({ seed: 2, cause: 'dishwasher-skips-rinse' });
  const complaint = records.complaints.at(-1)!;

  test('agent 1 gets only the complaint and who made the item', () => {
    expect(Object.keys(buildCase(records, complaint, 1)).sort()).toEqual(['complaint', 'item']);
  });

  test('agent 2 also gets its own table, without batch or rack labels', () => {
    const view = buildCase(records, complaint, 2);
    expect(view.wider).toBeUndefined();
    expect(view.timeline!.events.every((e) => e.orderId === complaint.orderId)).toBe(true);
    expect(JSON.stringify(view)).not.toMatch(/RACK-|SEASONING-MIX-|"lot"/);
  });

  test('agent 3 also gets earlier complaints, but nothing from the future', () => {
    const view = buildCase(records, records.complaints[2]!, 3);
    const now = records.complaints[2]!.at;
    expect(view.wider!.earlier.length).toBeGreaterThan(0);
    for (const { complaint: other, timeline } of view.wider!.earlier) {
      expect(other.at).toBeLessThan(now);
      for (const event of timeline.events) expect(event.at).toBeLessThanOrEqual(now);
    }
    for (const reading of view.wider!.readings) expect(reading.at).toBeLessThanOrEqual(now);
  });
});

test('each extra layer of context improves the score', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i);
  const [one, two, three] = ([1, 2, 3] as const).map((level) =>
    average(CAUSE_IDS.map((cause) => scoreAgent(level, decideByRules, cause, seeds))));
  expect(two!).toBeGreaterThan(one! + 0.15);
  expect(three!).toBeGreaterThan(two! + 0.15);
});
