import type { Records } from '../src/records/types';
import { CAUSE_IDS, NEW_CAUSE_IDS } from '../src/sim/causes';
import { runEvening } from '../src/sim/restaurant';
import { ROLES } from '../src/sim/types';

const SEEDS = Array.from({ length: 40 }, (_, seed) => seed);

describe('a calm evening', () => {
  const evenings = SEEDS.map((seed) => runEvening({ seed }));

  test('serves every course that was ordered', () => {
    for (const { records } of evenings) {
      const ordered = new Set(records.orders.map((o) => `${o.orderId}/${o.course}`));
      const delivered = records.events.filter((e) => e.event === 'delivered').map((e) => `${e.orderId}/${e.course}`);
      expect(delivered).toHaveLength(ordered.size);
      expect(new Set(delivered)).toEqual(ordered);
    }
  });

  test('gets almost no complaints', () => {
    const complaints = evenings.flatMap((e) => e.records.complaints);
    expect(complaints.length).toBeLessThanOrEqual(2);
  });

  test('never seats two parties at one table', () => {
    for (const { records } of evenings) {
      const seated = new Set<number>();
      const steps = [
        ...records.seatings.map((s) => ({ at: s.at, table: s.table, order: 1, arrives: true })),
        ...records.events.filter((e) => e.event === 'cleared').map((e) => ({ at: e.at, table: e.table, order: 0, arrives: false })),
      ].sort((a, b) => a.at - b.at || a.order - b.order);
      for (const step of steps) {
        if (step.arrives) expect(seated.has(step.table)).toBe(false);
        if (step.arrives) seated.add(step.table);
        else seated.delete(step.table);
      }
      expect(seated.size).toBe(0);
    }
  });

  test('leaves a trace of all 15 roles', () => {
    const { records } = evenings[0]!;
    const seen = new Set<string>([
      ...records.events.map((e) => e.role), ...records.supplies.map((s) => s.role),
      ...(records.seatings.length ? ['host'] : []), ...(records.readings.length ? ['maintenance'] : []),
      ...(records.tickets.length ? ['order-system'] : []),
    ]);
    expect([...seen].sort()).toEqual([...ROLES].sort());
  });
});

test('the same seed replays the same evening', () => {
  const options = { seed: 7, cause: 'saute-runs-late' } as const;
  expect(runEvening(options)).toEqual(runEvening(options));
});

/** Failures that end in the same kind of complaint, so the words alone don't settle it. */
const TIMELINE_CAUSES = ['grill-starts-early', 'saute-runs-late', 'expediter-overwhelmed'] as const;
const COLD_CAUSES = [
  ...TIMELINE_CAUSES, 'waiter-picks-up-late', 'heat-lamp-fails',
  'terminal-fires-early', 'burner-runs-cold', 'pager-fails', 'plates-stored-cold',
] as const;

describe.each([...CAUSE_IDS, ...NEW_CAUSE_IDS])('when %s', (cause) => {
  const evenings = SEEDS.map((seed) => runEvening({ seed, cause }));

  test('customers complain on most evenings', () => {
    const withComplaints = evenings.filter(({ records }) => records.complaints.length > 0).length;
    expect(withComplaints / evenings.length).toBeGreaterThan(0.75);
  });

  test('the answer key names the true cause', () => {
    const causes = evenings.flatMap((e) => e.answerKey.complaintCauses.map((c) => c.cause));
    const correct = causes.filter((c) => c === cause).length;
    expect(correct / causes.length).toBeGreaterThan(0.98);
  });
});

test('all nine cold-food failures can produce the same sentence', () => {
  const texts = COLD_CAUSES.map((cause) => new Set(SEEDS.flatMap((seed) => runEvening({ seed, cause }).records.complaints.map((c) => c.text))));
  const shared = [...texts[0]!].filter((text) => texts.every((set) => set.has(text)));
  expect(shared.length).toBeGreaterThan(0);
});

test('failures tied to supplies affect several stations, and customers never name the cause', () => {
  for (const cause of ['prep-doubles-salt', 'dishwasher-skips-rinse', 'supplier-sends-old-stock'] as const) {
    const evenings = SEEDS.map((seed) => runEvening({ seed, cause }));
    const stations = new Set(evenings.flatMap(({ records }) => records.complaints.map((c) =>
      records.tickets.find((t) => t.orderId === c.orderId && c.text.includes(t.item))!.station)));
    expect(stations.size).toBeGreaterThan(1);
    for (const { records } of evenings) {
      for (const { text } of records.complaints) expect(text).not.toMatch(/soap|detergent|rinse|batch|seasoning|\bold\b|supplier/i);
    }
  }
});

test.each(TIMELINE_CAUSES)('with complete records, one timeline is enough to spot %s', (cause) => {
  const found = SEEDS.flatMap((seed) => {
    const { records, answerKey } = runEvening({ seed, cause });
    return answerKey.complaintCauses.filter((c) => c.cause).map((c) => readTimeline(records, c.complaintId));
  });
  expect(found.filter((c) => c === cause).length / found.length).toBeGreaterThan(0.95);
});

/** A person's reasoning with perfect records: find the biggest unexplained delay. */
function readTimeline(records: Records, complaintId: number): (typeof TIMELINE_CAUSES)[number] {
  const complaint = records.complaints.find((c) => c.id === complaintId)!;
  const named = records.tickets.find((t) => t.orderId === complaint.orderId && complaint.text.includes(t.item))!;
  const course = records.orders.find((o) => o.dishId === named.dishId)!.course;
  const events = records.events.filter((e) => e.orderId === complaint.orderId && e.course === course);
  const due = named.dueAt;
  const finished = (role: string): number[] => events.filter((e) => e.event === 'finished' && e.role === role).map((e) => e.at);
  const allReady = Math.max(...events.filter((e) => e.event === 'finished').map((e) => e.at));
  const called = events.find((e) => e.event === 'called')!.at;

  const delays: Record<(typeof TIMELINE_CAUSES)[number], number> = {
    'grill-starts-early': due - Math.min(due, ...finished('grill')),
    'saute-runs-late': Math.max(due, ...finished('saute')) - due,
    'expediter-overwhelmed': called - allReady,
  };
  return TIMELINE_CAUSES.reduce((worst, id) => (delays[id] > delays[worst] ? id : worst));
}
