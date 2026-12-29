export const ROLES = [
  'host', 'waiter', 'bartender', 'busser',
  'grill', 'saute', 'fry', 'cold-station', 'pastry',
  'prep-cook', 'dishwasher', 'expediter',
  'purchasing', 'maintenance', 'order-system',
] as const;
export type RoleName = (typeof ROLES)[number];

export type StationName = 'grill' | 'saute' | 'fry' | 'cold-station' | 'pastry' | 'bartender';
export type Course = 'drinks' | 'starter' | 'main' | 'dessert';

/** Minutes since the restaurant opened. */
export type Minutes = number;

/** One part of a dish, made by one station. A steak dinner has a steak and a side. */
export interface Component {
  id: number;
  dishId: number;
  name: string;
  station: StationName;
  cookMinutes: number;
  hot: boolean;
  note: string | null;
  dueAt: Minutes;
  finishedAt: Minutes | null;
  /** What it was made with. The same names show up in the logs. */
  source: Source;
}

/** The equipment and supplies behind one item. Null where it doesn't apply. */
export interface Source {
  burner: string | null;
  supplier: string | null;
  lot: string | null;
  tub: string | null;
  prepBatch: string | null;
  washer: string | null;
  shelf: string | null;
  rack: string | null;
}

export interface Dish {
  id: number;
  orderId: number;
  name: string;
  course: Course;
  seat: number;
  note: string | null;
  components: Component[];
}

export interface Order {
  id: number;
  table: number;
  partySize: number;
  /** Where the waiter typed the order in. */
  terminal: string;
  /** What buzzes when the table's food is ready. */
  pager: string;
  enteredAt: Minutes;
  dishes: Dish[];
}

/** What the roles say to each other. */
export type Message =
  | { type: 'open' }
  | { type: 'party-arrived'; partySize: number }
  | { type: 'party-seated'; table: number; partySize: number }
  | { type: 'order-entered'; order: Order }
  | { type: 'make'; order: Order; dish: Dish; component: Component }
  | { type: 'start-cooking'; order: Order; dish: Dish; component: Component }
  | { type: 'component-done'; order: Order; dish: Dish }
  | { type: 'course-called'; order: Order; course: Course }
  | { type: 'course-delivered'; order: Order; course: Course; pickedUpAt: Minutes }
  | { type: 'table-finished'; table: number }
  | { type: 'dishes-returned'; count: number }
  | { type: 'table-ready'; table: number }
  | { type: 'check-equipment' };
