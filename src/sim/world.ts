import type { Records, PlateEvent } from '../records/types';
import { culpritOf, type CauseId, type Failure } from './causes';
import type { Random } from './random';
import type { Message, Minutes, RoleName, Source } from './types';

export type Role = (message: Message, world: World) => void;

interface Scheduled { at: Minutes; sequence: number; to: RoleName; message: Message }

/**
 * The restaurant's clock and message queue. Roles only talk by sending
 * messages through here, much like services on an event bus.
 */
export class World {
  now: Minutes = 0;
  readonly records: Records = {
    seatings: [], orders: [], tickets: [], events: [], supplies: [], readings: [], complaints: [],
  };
  readonly complaintCauses: { complaintId: number; cause: CauseId | null }[] = [];
  /** Supplies in use now. Each key has a few to choose from. */
  readonly stock = new Map<string, Partial<Source>[]>();
  /** Batches and racks that went wrong, and why. */
  readonly spoiled = new Map<string, CauseId>();

  private queue: Scheduled[] = [];
  private sequence = 0;
  private ids = 0;
  private touched = new Map<number, CauseId>();

  constructor(
    readonly random: Random,
    readonly closesAt: Minutes,
    private readonly roles: Record<RoleName, Role>,
    private readonly failures: Failure[],
  ) {}

  nextId(): number {
    return ++this.ids;
  }

  send(to: RoleName, message: Message, afterMinutes = 0): void {
    if (afterMinutes < 0) throw new Error(`Cannot send "${message.type}" into the past`);
    const item: Scheduled = { at: this.now + afterMinutes, sequence: this.sequence++, to, message };
    let low = 0;
    let high = this.queue.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((this.queue[middle] as Scheduled).at <= item.at) low = middle + 1;
      else high = middle;
    }
    this.queue.splice(low, 0, item);
  }

  run(): void {
    for (let next = this.queue.shift(); next; next = this.queue.shift()) {
      this.now = next.at;
      this.roles[next.to](next.message, this);
    }
  }

  log(event: Omit<PlateEvent, 'at'>, at: Minutes = this.now): void {
    this.records.events.push({ ...event, at });
  }

  /** Is this failure happening at the given time? */
  isActive(cause: CauseId, at: Minutes = this.now): boolean {
    return this.failures.some((failure) => failure.cause === cause && at >= failure.startsAt && at < failure.endsAt);
  }

  /** Notes that a failure affected an order, so the answer key knows the cause of a later complaint. */
  blame(cause: CauseId, orderId: number): void {
    this.touched.set(orderId, cause);
  }

  /**
   * Is this failure happening now, to this order? Asking also notes the blame.
   * Causes tied to one piece of equipment only count when the order used it.
   */
  isBroken(cause: CauseId, orderId: number, used?: string | null): boolean {
    const culprit = this.culpritNow(cause);
    const active = this.isActive(cause) && (culprit === undefined || culprit === used);
    if (active) this.blame(cause, orderId);
    return active;
  }

  /** Is this failure spoiling supplies made with, or sent by, this culprit right now? */
  isBrokenSupply(cause: CauseId, used: string): boolean {
    return this.isActive(cause) && this.culpritNow(cause) === used;
  }

  private culpritNow(cause: CauseId): string | undefined {
    return this.failures.find((failure) => failure.cause === cause)?.culprit ?? culpritOf(cause);
  }

  trueCause(orderId: number): CauseId | null {
    return this.touched.get(orderId) ?? null;
  }
}
