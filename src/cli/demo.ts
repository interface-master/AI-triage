import { parseArgs } from 'node:util';
import { addMess } from '../records/mess';
import { clock } from '../records/store';
import type { Records } from '../records/types';
import { CAUSES } from '../sim/causes';
import { runEvening } from '../sim/restaurant';
import { causeOption, fail, wholeNumber } from './options';

/** Runs one evening and prints the first complaint with the timeline behind it. */
function main(): void {
  const { values } = parseArgs({
    options: { seed: { type: 'string', default: '1' }, cause: { type: 'string' }, answer: { type: 'boolean', default: false } },
  });
  const seed = wholeNumber(values.seed, 'seed', 0);
  const evening = runEvening({ seed, cause: causeOption(values.cause) });
  const records = addMess(evening.records, seed);

  const orders = new Set(records.orders.map((row) => row.orderId)).size;
  console.log(`Evening ${seed}: ${orders} orders, ${records.complaints.length} complaints`);

  const complaint = records.complaints[0];
  if (!complaint) return;
  const time = (minutes: number): string => clock(minutes).slice(11, 16);
  const course = findCourse(records, complaint.orderId, complaint.text);
  console.log(`\n${time(complaint.at)}  Table ${complaint.table}: "${complaint.text}"\n\nTimeline for that ${course} course (some records may be missing):`);

  const items = new Map(records.tickets.map((ticket) => [ticket.componentId, ticket]));
  const courseEvents = records.events.filter((e) => e.orderId === complaint.orderId && e.course === course);
  for (const event of courseEvents.sort((a, b) => a.at - b.at)) {
    const ticket = event.componentId === null ? undefined : items.get(event.componentId);
    const detail = ticket ? `${ticket.item} (due ${time(ticket.dueAt)})` : `${course} course`;
    console.log(`  ${time(event.at)}  ${event.role.padEnd(13)}${event.event.padEnd(11)}${detail}`);
  }

  if (values.answer) {
    const cause = evening.answerKey.complaintCauses.find((c) => c.complaintId === complaint.id)?.cause;
    console.log(`\nAnswer: ${cause ? `${CAUSES[cause].role}. ${CAUSES[cause].summary}` : 'nothing was broken'}`);
  } else {
    console.log('\nWho should get the ticket? Add --answer to check.');
  }
}

/** Finds which course of the order contains the item the customer named. */
function findCourse(records: Records, orderId: number, complaint: string): string {
  const named = records.tickets.find((t) => t.orderId === orderId && complaint.includes(t.item));
  const dish = records.orders.find((o) => o.dishId === named?.dishId);
  if (!dish) throw new Error('The complaint does not match any dish on the order');
  return dish.course;
}

try {
  main();
} catch (error) {
  fail(error);
}
