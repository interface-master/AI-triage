import type { Complaint, EquipmentReading, OrderRecord, PlateEvent, Records, StationTicket } from '../records/types';
import type { Minutes, RoleName } from '../sim/types';

/**
 * What each agent is allowed to see. Every agent gets everything the one before it had.
 *   1: the complaint and who made the item
 *   2: plus all the logs and equipment readings behind that course
 *   3: plus tickets, both tonight's and solved ones from past evenings
 */
export type AgentLevel = 1 | 2 | 3;

export interface Logs {
  /** The ticket for the item the customer named. */
  item: StationTicket;
  orders: OrderRecord[];
  tickets: StationTicket[];
  events: PlateEvent[];
  readings: EquipmentReading[];
}

/** A complaint with the logs behind it. */
export interface Incident { complaint: Complaint; logs: Logs }

/**
 * A solved ticket from an earlier evening. Many went to the wrong role first,
 * and the closing notes say who really caused it and what gave it away.
 */
export interface PastTicket extends Incident {
  firstFiledTo: RoleName;
  /** The reply from the first role, if it turned the ticket down. */
  rejection: string | null;
  solvedBy: RoleName;
  resolution: string;
  sign: string;
}

export interface CaseView {
  complaint: Complaint;
  item: { name: string; madeBy: RoleName };
  logs?: Logs;
  tickets?: { tonight: Incident[]; past: PastTicket[] };
}

/** Builds a case for one agent, using only what was known at the given time. */
export function buildCase(
  records: Records, complaint: Complaint, level: AgentLevel, past: PastTicket[] = [], asOf: Minutes = complaint.at,
): CaseView {
  const logs = findLogs(records, complaint, asOf);
  const view: CaseView = { complaint, item: { name: logs.item.item, madeBy: logs.item.station } };
  if (level >= 2) view.logs = logs;
  if (level >= 3) {
    const tonight = records.complaints
      .filter((other) => other.id !== complaint.id && other.at <= asOf)
      .map((other) => ({ complaint: other, logs: findLogs(records, other, asOf) }));
    view.tickets = { tonight, past };
  }
  return view;
}

export function findLogs(records: Records, complaint: Complaint, asOf: Minutes): Logs {
  const plates = records.orders.filter((o) => o.orderId === complaint.orderId && o.seat === complaint.seat);
  const item = records.tickets.find((t) => complaint.text.includes(t.item) && plates.some((o) => o.dishId === t.dishId));
  const course = plates.find((o) => o.dishId === item?.dishId)?.course;
  if (!item || !course) throw new Error(`Complaint ${complaint.id} does not match any dish on its order`);

  const orders = records.orders.filter((o) => o.orderId === complaint.orderId && o.course === course);
  const dishes = new Set(orders.map((o) => o.dishId));
  return {
    item,
    orders,
    tickets: records.tickets.filter((t) => dishes.has(t.dishId)),
    events: records.events.filter((e) => e.orderId === complaint.orderId && e.course === course && e.at <= asOf),
    readings: records.readings.filter((r) => r.at <= complaint.at && r.at > complaint.at - 30),
  };
}
