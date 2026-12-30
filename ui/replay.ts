import { addMess } from '../src/records/mess';
import { clock } from '../src/records/clock';
import type { Complaint, Evening, PlateEvent, Records, StationTicket } from '../src/records/types';
import { CAUSES, culpritOf, lastsAllEvening, type CauseId, type Failure } from '../src/sim/causes';
import { DELICATE } from '../src/sim/customers';
import { MENU } from '../src/sim/menu';
import { runEvening } from '../src/sim/restaurant';
import type { Minutes } from '../src/sim/types';

/** Waits this long never happen on a calm evening, and always happen when something slow is broken. */
const TOO_LONG = 5;
/** How long a wait goes on before it is worth showing in red. */
const NOTICED_AFTER = 2;

/** Something that went wrong with an order, and when it began to show. */
export interface Trouble { from: Minutes; says: string }

export interface Part {
  ticket: StationTicket;
  startedAt: Minutes;
  finishedAt: Minutes;
  trouble: Trouble | null;
}

/** One course for one table, followed from the waiter's terminal to the table. */
export interface CourseRun {
  key: string;
  orderId: number;
  table: number;
  course: string;
  terminal: string;
  pager: string;
  enteredAt: Minutes;
  parts: Part[];
  calledAt: Minutes;
  pickedUpAt: Minutes;
  deliveredAt: Minutes;
  /** Everything that went wrong, earliest first. */
  troubles: Trouble[];
}

export interface Show {
  evening: Evening;
  /** What the agents may read: some rows are missing and one clock is wrong. */
  messy: Records;
  runs: CourseRun[];
  endsAt: Minutes;
}

export function stage(seed: number, failures: Failure[]): Show {
  const evening = runEvening({ seed, failures });
  const runs = followCourses(evening.records, failures);
  return { evening, messy: messUp(evening.records, seed), runs, endsAt: Math.max(...runs.map((run) => run.deliveredAt)) + 15 };
}

/**
 * Seatings are left out because their number changes when something breaks. That would shift which later rows go
 * missing, and so change evidence from before the break. The agents never read them.
 */
export const messUp = (records: Records, seed: number): Records => addMess({ ...records, seatings: [] }, seed);

/** Breaks one thing from the given time. Whatever was broken before gets repaired, so one thing is broken at a time. */
export function breakNow(failures: Failure[], cause: CauseId, now: Minutes): Failure[] {
  return [...repairNow(failures, now), { cause, startsAt: lastsAllEvening(cause) ? 0 : now, endsAt: Infinity }];
}

export function repairNow(failures: Failure[], now: Minutes): Failure[] {
  return failures.map((f) => ({ ...f, endsAt: Math.min(f.endsAt, now) })).filter((f) => f.endsAt > f.startsAt);
}

export const brokenAt = (failures: Failure[], at: Minutes): Failure | undefined =>
  failures.find((f) => at >= f.startsAt && at < f.endsAt);

export function complaintCause({ evening }: Show, complaint: Complaint): CauseId | null {
  return evening.answerKey.complaintCauses.find((c) => c.complaintId === complaint.id)?.cause ?? null;
}

export const runOf = ({ runs }: Show, { orderId, text, seat }: Complaint, records: Records): CourseRun | undefined => {
  const dishes = new Set(records.orders.filter((o) => o.orderId === orderId && o.seat === seat).map((o) => o.dishId));
  return runs.find((run) => run.orderId === orderId && run.parts.some(({ ticket }) => dishes.has(ticket.dishId) && text.includes(ticket.item)));
};

function followCourses(records: Records, failures: Failure[]): CourseRun[] {
  const eventsOf = Map.groupBy(records.events.filter((e) => e.orderId !== null), (e) => `${e.orderId}/${e.course}`);
  const ticketOf = new Map(records.tickets.map((ticket) => [ticket.dishId, records.tickets.filter((t) => t.dishId === ticket.dishId)]));
  const madeAt = new Map(records.supplies.map((s) => [s.label, s.at]));

  return [...Map.groupBy(records.orders, (o) => `${o.orderId}/${o.course}`)].map(([key, orders]) => {
    const events = eventsOf.get(key) ?? [];
    const when = (name: PlateEvent['event'], componentId: number | null = null): Minutes =>
      events.find((e) => e.event === name && e.componentId === componentId)!.at;
    const { orderId, table, course, terminal, pager, enteredAt } = orders[0]!;
    const run: CourseRun = {
      key, orderId, table, course, terminal, pager, enteredAt,
      calledAt: when('called'), pickedUpAt: when('picked-up'), deliveredAt: when('delivered'),
      parts: orders.flatMap((o) => ticketOf.get(o.dishId) ?? []).map((ticket) => ({
        ticket, startedAt: when('started', ticket.componentId), finishedAt: when('finished', ticket.componentId), trouble: null,
      })),
      troubles: [],
    };
    for (const part of run.parts) part.trouble = troubleWith(part, run, failures, madeAt);
    run.troubles = [...run.parts.flatMap((part) => part.trouble ?? []), ...troubleOnPass(run, failures)].sort((a, b) => a.from - b.from);
    return run;
  });
}

/** What went wrong with one item while it was made. */
function troubleWith({ ticket, startedAt, finishedAt }: Part, run: CourseRun, failures: Failure[], madeAt: Map<string, Minutes>): Trouble | null {
  const { item, dueAt, tub, prepBatch, washer, rack, shelf, supplier, lot } = ticket;
  const late = Math.round(finishedAt - dueAt);
  if (late <= -TOO_LONG) return { from: startedAt, says: `The ${item} was cooked ${-late} minutes too early.` };
  if (late >= TOO_LONG) return { from: dueAt, says: `The ${item} was ${late} minutes late.` };

  const during = (cause: CauseId, at: Minutes | undefined): boolean =>
    at !== undefined && failures.some((f) => f.cause === cause && at >= f.startsAt && at < f.endsAt);
  const uses = (cause: CauseId, used: string | null): boolean => used !== null && used === culpritOf(cause);
  if (ticket.station === 'saute' && during('saute-over-salts', finishedAt)) return { from: startedAt, says: `The ${item} was salted twice.` };
  if (uses('prep-doubles-salt', tub) && during('prep-doubles-salt', madeAt.get(prepBatch!))) return { from: startedAt, says: `The ${item} used the salty mix from ${tub}.` };
  if (uses('plates-stored-cold', shelf) && HOT.has(item) && during('plates-stored-cold', run.deliveredAt)) return { from: finishedAt, says: `The ${item} went on a cold plate from ${shelf}.` };
  if (!DELICATE.has(item)) return null;
  if (uses('dishwasher-skips-rinse', washer) && during('dishwasher-skips-rinse', madeAt.get(rack!))) return { from: finishedAt, says: `The ${item} was served from ${washer}'s unrinsed rack.` };
  if (uses('supplier-sends-old-stock', supplier) && during('supplier-sends-old-stock', madeAt.get(lot!))) return { from: startedAt, says: `The ${item} was made with old stock from ${supplier}.` };
  return null;
}

/** What went wrong after the cooking: waiting for the call, waiting for the waiter, or sitting under a dead lamp. */
function troubleOnPass({ parts, calledAt, pickedUpAt }: CourseRun, failures: Failure[]): Trouble[] {
  const found: Trouble[] = [];
  const ready = Math.max(...parts.map((part) => part.finishedAt));
  if (calledAt - ready >= TOO_LONG) found.push({ from: ready + NOTICED_AFTER, says: `The plates were ready, but the call came ${Math.round(calledAt - ready)} minutes later.` });
  if (pickedUpAt - calledAt >= TOO_LONG) found.push({ from: calledAt + NOTICED_AFTER, says: `The waiter was called, but came ${Math.round(pickedUpAt - calledAt)} minutes later.` });
  const lamp = failures.find((f) => f.cause === 'heat-lamp-fails' && pickedUpAt >= f.startsAt && pickedUpAt < f.endsAt);
  const firstHot = Math.min(...parts.filter((part) => HOT.has(part.ticket.item)).map((part) => part.finishedAt));
  if (lamp && firstHot < Infinity) found.push({ from: Math.max(firstHot, lamp.startsAt), says: 'The heat lamp was off while the plates waited.' });
  return found;
}

const HOT = new Set(MENU.flatMap((recipe) => recipe.parts).filter((part) => part.hot).map((part) => part.name));

export const time = (minutes: Minutes): string => clock(minutes).slice(11, 16);
export const ownerOf = (cause: CauseId) => CAUSES[cause].role;
