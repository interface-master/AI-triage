import type { Failure } from '../src/sim/causes';
import { CAUSE_IDS, culpritOf } from '../src/sim/causes';
import { fileTickets, promptFor } from '../ui/clerk';
import { breakNow, brokenAt, repairNow, stage } from '../ui/replay';

const broken = (cause: (typeof CAUSE_IDS)[number], at = 30): Failure[] => breakNow([], cause, at);

describe('breaking things part way through an evening', () => {
  test('never changes what has already happened', () => {
    const calm = stage(4, []);
    for (const cause of CAUSE_IDS.filter((id) => id !== 'supplier-sends-old-stock')) {
      const after = stage(4, broken(cause, 60));
      for (const from of ['evening', 'messy'] as const) {
        const past = ({ [from]: source }: typeof calm) => {
          const { events, complaints, readings } = 'records' in source ? source.records : source;
          // Clocks can be up to 2 minutes fast, so stop a little earlier.
          return [events, complaints, readings].map((rows) => rows.filter((row) => row.at < 55));
        };
        expect(past(after)).toEqual(past(calm));
      }
    }
  });

  test('only one thing is broken at a time, and repairs stick', () => {
    const failures = breakNow(broken('pager-fails', 30), 'grill-starts-early', 50);
    expect(brokenAt(failures, 40)?.cause).toBe('pager-fails');
    expect(brokenAt(failures, 60)?.cause).toBe('grill-starts-early');
    expect(brokenAt(repairNow(failures, 70), 80)).toBeUndefined();
  });
});

describe('orders in red', () => {
  test('a calm evening has none', () => {
    for (let seed = 0; seed < 15; seed++) expect(stage(seed, []).runs.flatMap((run) => run.troubles)).toEqual([]);
  });

  test.each(CAUSE_IDS)('%s shows trouble on every order behind a complaint', (cause) => {
    const tickets = [1, 2, 3].flatMap((seed) => fileTickets(stage(seed, broken(cause))));
    const caused = tickets.filter((ticket) => ticket.cause === cause);
    expect(caused.length).toBeGreaterThan(0);
    for (const { run, complaint } of caused) {
      expect(run!.troubles.length).toBeGreaterThan(0);
      expect(run!.troubles[0]!.from).toBeLessThanOrEqual(complaint.at);
    }
  });
});

describe('the three agents on screen', () => {
  const tickets = fileTickets(stage(2, broken('pager-fails')));

  test('are never told what was broken', () => {
    for (const { filings, filedAt } of tickets) {
      for (const { view } of filings) {
        expect(view).not.toHaveProperty('cause');
        for (const other of view.tickets?.tonight ?? []) expect(other.complaint.at).toBeLessThanOrEqual(filedAt);
      }
      expect(promptFor(filings[0]!)).not.toContain(culpritOf('pager-fails'));
    }
  });

  test('agent 3 names the evidence behind its answer', () => {
    const reasons = tickets.filter((t) => t.cause).map((t) => t.filings[2]!.answer);
    expect(reasons.filter(({ role, reason }) => role === 'maintenance' && reason.includes('pager-4')).length).toBeGreaterThan(reasons.length / 2);
  });
});
