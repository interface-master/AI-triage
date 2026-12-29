import type { Records } from '../src/records/types';
import { CAUSE_IDS, type CauseId } from '../src/sim/causes';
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

describe.each(CAUSE_IDS)('when %s', (cause) => {
  const evenings = SEEDS.map((seed) => runEvening({ seed, cause }));

  test('customers complain every evening', () => {
    for (const { records } of evenings) expect(records.complaints.length).toBeGreaterThan(0);
  });

  test('the answer key names the true cause', () => {
    const causes = evenings.flatMap((e) => e.answerKey.complaintCauses.map((c) => c.cause));
    const correct = causes.filter((c) => c === cause).length;
    expect(correct / causes.length).toBeGreaterThan(0.99);
  });

  test('the complaint sounds the same as for the other causes', () => {
    const texts = (id: CauseId): Set<string> => new Set(SEEDS.flatMap((seed) => runEvening({ seed, cause: id }).records.complaints.map((c) => c.text)));
    const mine = texts(cause);
    for (const other of CAUSE_IDS.filter((id) => id !== cause)) {
      expect([...texts(other)].some((text) => mine.has(text))).toBe(true);
    }
  });

  test('complete records are enough to tell which role is responsible', () => {
    const complaints = evenings.flatMap((e) =>
      e.answerKey.complaintCauses.filter((c) => c.cause).map((c) => readTimeline(e.records, c.complaintId)),
    );
    const correct = complaints.filter((found) => found === cause).length;
    expect(correct / complaints.length).toBeGreaterThan(0.95);
  });
});

/** A person's reasoning with perfect records: find the biggest unexplained delay. */
function readTimeline(records: Records, complaintId: number): CauseId {
  const complaint = records.complaints.find((c) => c.id === complaintId)!;
  const named = records.tickets.find((t) => t.orderId === complaint.orderId && complaint.text.includes(t.item))!;
  const course = records.orders.find((o) => o.dishId === named.dishId)!.course;
  const events = records.events.filter((e) => e.orderId === complaint.orderId && e.course === course);
  const due = named.dueAt;
  const finished = (role: string): number[] => events.filter((e) => e.event === 'finished' && e.role === role).map((e) => e.at);
  const allReady = Math.max(...events.filter((e) => e.event === 'finished').map((e) => e.at));
  const called = events.find((e) => e.event === 'called')!.at;

  const delays: Record<CauseId, number> = {
    'grill-starts-early': due - Math.min(due, ...finished('grill')),
    'saute-runs-late': Math.max(due, ...finished('saute')) - due,
    'expediter-overwhelmed': called - allReady,
  };
  return CAUSE_IDS.reduce((worst, id) => (delays[id] > delays[worst] ? id : worst));
}
