import { parseArgs } from 'node:util';
import { findLogs } from '../clerk/views';
import { addMess } from '../records/mess';
import { clock } from '../records/store';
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
  const { item, orders } = findLogs(records, complaint, complaint.at);
  const course = orders[0]?.course;
  console.log(`\n${time(complaint.at)}  Table ${complaint.table}: "${complaint.text}"\n\nTimeline for that ${course} course (some records may be missing):`);

  const items = new Map(records.tickets.map((ticket) => [ticket.componentId, ticket]));
  const courseEvents = records.events.filter((e) => e.orderId === complaint.orderId && e.course === course);
  for (const event of courseEvents.sort((a, b) => a.at - b.at)) {
    const ticket = event.componentId === null ? undefined : items.get(event.componentId);
    const detail = ticket ? `${ticket.item} (due ${time(ticket.dueAt)})` : `${course} course`;
    console.log(`  ${time(event.at)}  ${event.role.padEnd(13)}${event.event.padEnd(11)}${detail}`);
  }

  const used = [orders[0]?.terminal, orders[0]?.pager, item.burner, item.tub, item.washer, item.shelf, item.supplier];
  console.log(`\nWhat the ${item.item} passed through: ${used.filter(Boolean).join(', ')}`);

  if (values.answer) {
    const cause = evening.answerKey.complaintCauses.find((c) => c.complaintId === complaint.id)?.cause;
    console.log(`\nAnswer: ${cause ? `${CAUSES[cause].role}. ${CAUSES[cause].summary}` : 'nothing was broken'}`);
  } else {
    console.log('\nWho should get the ticket? Add --answer to check.');
  }
}

try {
  main();
} catch (error) {
  fail(error);
}
