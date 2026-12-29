import type { Records, PlateEvent } from '../records/types';
import type { CauseId, Failure } from './causes';
import type { Random } from './random';
import type { Message, Minutes, RoleName } from './types';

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
  /** Latest labels in use, such as the current beef delivery or a clean dish rack. */
  readonly stock = new Map<string, string>();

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

  /**
   * Is this cause active now? Asking also notes that the order was affected,
   * which is how the answer key knows the true cause of a later complaint.
   */
  isBroken(cause: CauseId, orderId: number): boolean {
    const active = this.failures.some(
      (failure) => failure.cause === cause && this.now >= failure.startsAt && this.now < failure.endsAt,
    );
    if (active) this.touched.set(orderId, cause);
    return active;
  }

  trueCause(orderId: number): CauseId | null {
    return this.touched.get(orderId) ?? null;
  }
}
