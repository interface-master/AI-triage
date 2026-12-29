import type { Complaint, EquipmentReading, OrderRecord, PlateEvent, Records, StationTicket } from '../records/types';
import type { Minutes, RoleName } from '../sim/types';

/** What each agent is allowed to see. Every agent gets everything the one before it had. */
export type AgentLevel = 1 | 2 | 3;

/** The course a customer complained about, as one table's own records show it. */
export interface Timeline {
  dueAt: Minutes;
  orders: OrderRecord[];
  /** Station tickets without batch and rack labels, which only agent 3 can see. */
  tickets: Omit<StationTicket, 'lot' | 'prepBatch' | 'rack'>[];
  events: PlateEvent[];
}

export interface EarlierComplaint {
  complaint: Complaint;
  item: ItemDetails;
  timeline: Timeline;
}

/** The item a customer named, with the shared supplies that went into it. */
export interface ItemDetails { name: string; madeBy: RoleName; prepBatch: string | null; rack: string | null }

export interface CaseView {
  complaint: Complaint;
  item: { name: string; madeBy: RoleName };
  /** Agents 2 and 3. */
  timeline?: Timeline;
  /** Agent 3 only. */
  wider?: { item: ItemDetails; earlier: EarlierComplaint[]; readings: EquipmentReading[] };
}

/** Builds a case for one agent. Nothing from after the complaint is included. */
export function buildCase(records: Records, complaint: Complaint, level: AgentLevel): CaseView {
  const { item, timeline } = lookUp(records, complaint, complaint.at);
  const view: CaseView = { complaint, item: { name: item.name, madeBy: item.madeBy } };
  if (level >= 2) view.timeline = timeline;
  if (level >= 3) {
    view.wider = {
      item,
      earlier: records.complaints
        .filter((other) => other.id !== complaint.id && other.at < complaint.at)
        .map((other) => ({ complaint: other, ...lookUp(records, other, complaint.at) })),
      readings: records.readings.filter((reading) => reading.at <= complaint.at),
    };
  }
  return view;
}

function lookUp(records: Records, complaint: Complaint, asOf: Minutes): { item: ItemDetails; timeline: Timeline } {
  const ticket = records.tickets.find((t) => t.orderId === complaint.orderId && complaint.text.includes(t.item));
  const course = records.orders.find((o) => o.dishId === ticket?.dishId)?.course;
  if (!ticket || !course) throw new Error(`Complaint ${complaint.id} does not match any dish on its order`);

  const orders = records.orders.filter((o) => o.orderId === complaint.orderId && o.course === course);
  const dishes = new Set(orders.map((o) => o.dishId));
  return {
    item: { name: ticket.item, madeBy: ticket.station, prepBatch: ticket.prepBatch, rack: ticket.rack },
    timeline: {
      dueAt: ticket.dueAt,
      orders,
      tickets: records.tickets
        .filter((t) => dishes.has(t.dishId))
        .map(({ lot: _lot, prepBatch: _batch, rack: _rack, ...rest }) => rest),
      events: records.events.filter((e) => e.orderId === complaint.orderId && e.course === course && e.at <= asOf),
    },
  };
}
