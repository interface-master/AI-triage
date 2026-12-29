import type { Course, Component, Minutes, Order } from './types';
import { servedTemperature } from './temperature';
import type { World } from './world';

const COLD_COMPLAINTS = [
  (item: string) => `My ${item} was cold.`,
  (item: string) => `The ${item} came out lukewarm.`,
  (item: string) => `Excuse me, this ${item} isn't hot at all.`,
  (item: string) => `I had to send my ${item} back because it was cold.`,
];

/**
 * Customers judge what reaches the table. They know nothing about the kitchen,
 * so three different failures can produce the very same sentence.
 */
export function tasteCourse(world: World, order: Order, course: Course, pickedUpAt: Minutes): void {
  const coldParts: Component[] = [];
  for (const dish of order.dishes.filter((d) => d.course === course)) {
    for (const part of dish.components) {
      if (!part.hot || part.finishedAt === null) continue;
      const served = servedTemperature(pickedUpAt - part.finishedAt, world.now - pickedUpAt);
      if (served < world.random.between(50, 55)) coldParts.push(part);
    }
  }
  if (coldParts.length === 0 || !world.random.chance(0.85)) return;

  const complaint = {
    id: world.nextId(),
    table: order.table,
    orderId: order.id,
    text: world.random.pick(COLD_COMPLAINTS)(world.random.pick(coldParts).name),
    at: world.now + world.random.between(1, 3),
  };
  world.records.complaints.push(complaint);
  world.complaintCauses.push({ complaintId: complaint.id, cause: world.trueCause(order.id) });
}
