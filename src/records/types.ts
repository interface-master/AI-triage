import type { CauseId, Failure } from '../sim/causes';
import type { Minutes, RoleName, Source } from '../sim/types';

/** What a real restaurant would write down. The clerk may read all of these. */
export interface Records {
  seatings: Seating[];
  orders: OrderRecord[];
  tickets: StationTicket[];
  events: PlateEvent[];
  supplies: SupplyRecord[];
  readings: EquipmentReading[];
  complaints: Complaint[];
}

export interface Seating { table: number; partySize: number; at: Minutes }

/** A dish as the waiter entered it. */
export interface OrderRecord {
  orderId: number; dishId: number; table: number; seat: number;
  dish: string; course: string; waiterNote: string | null; enteredAt: Minutes;
  terminal: string; pager: string;
}

/** The same dish as a station received it, one row per part. */
export interface StationTicket extends Source {
  componentId: number; dishId: number; orderId: number;
  station: RoleName; item: string; note: string | null; dueAt: Minutes;
}

export type PlateEventName =
  | 'started' | 'finished' | 'called' | 'picked-up' | 'delivered' | 'cleared';

export interface PlateEvent {
  role: RoleName; event: PlateEventName; at: Minutes;
  table: number; orderId: number | null; course: string | null; componentId: number | null;
}

export interface SupplyRecord { role: RoleName; kind: 'lot' | 'prep-batch' | 'rack'; label: string; item: string; at: Minutes }
export interface EquipmentReading { equipment: string; celsius: number; at: Minutes }
export interface Complaint { id: number; table: number; seat: number; orderId: number; text: string; at: Minutes }

/** What really happened. The clerk must never read this. */
export interface AnswerKey {
  seed: number;
  failures: Failure[];
  complaintCauses: { complaintId: number; cause: CauseId | null }[];
}

export interface Evening {
  records: Records;
  answerKey: AnswerKey;
}
