import { addMess } from '../src/records/mess';
import { runEvening } from '../src/sim/restaurant';

const { records } = runEvening({ seed: 3, cause: 'grill-starts-early' });

test('loses about a tenth of the timeline but never an order or complaint', () => {
  const messy = addMess(records, 3);
  const kept = messy.events.length / records.events.length;
  expect(kept).toBeGreaterThan(0.85);
  expect(kept).toBeLessThan(0.95);
  expect(messy.orders).toEqual(records.orders);
  expect(messy.complaints).toEqual(records.complaints);
});

test('shifts only one role, and by no more than the limit', () => {
  const messy = addMess(records, 3, { missing: 0, clockDrift: 2 });
  const shifted = messy.events.map((e, i) => ({ role: e.role, by: e.at - records.events[i]!.at })).filter((e) => e.by !== 0);
  expect(new Set(shifted.map((e) => e.role)).size).toBeLessThanOrEqual(1);
  for (const { by } of shifted) expect(Math.abs(by)).toBeLessThanOrEqual(2.001);
});

test('does not change the original records', () => {
  const before = structuredClone(records);
  addMess(records, 9);
  expect(records).toEqual(before);
});
