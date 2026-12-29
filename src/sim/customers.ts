import { servedTemperature } from './temperature';
import type { Component, Course, Minutes, Order } from './types';
import type { World } from './world';

type Problem = 'cold' | 'salty' | 'strange';

/** Detergent is easy to taste in these, and hidden by stronger flavours in the rest. */
const DELICATE = new Set(['house red', 'gin sour', 'lemonade', 'soup', 'salad', 'ice cream']);

const WORDS: Record<Problem, ((item: string) => string)[]> = {
  cold: [
    (item) => `My ${item} was cold.`,
    (item) => `The ${item} came out lukewarm.`,
    (item) => `Excuse me, this ${item} isn't hot at all.`,
    (item) => `I had to send my ${item} back because it was cold.`,
  ],
  salty: [
    (item) => `My ${item} was far too salty.`,
    (item) => `The ${item} was so salty I couldn't finish it.`,
  ],
  // Customers rarely say "detergent". That would give the answer away.
  strange: [
    (item) => `My ${item} tasted strange.`,
    (item) => `Something was off about the ${item}.`,
  ],
};

/**
 * Customers judge what reaches the table. They know nothing about the kitchen,
 * so different failures can produce the very same sentence.
 */
export function tasteCourse(world: World, order: Order, course: Course, pickedUpAt: Minutes): void {
  const found: { problem: Problem; item: string }[] = [];
  const parts = order.dishes.filter((dish) => dish.course === course).flatMap((dish) => dish.components);
  for (const part of parts) {
    if (isCold(world, order, part, pickedUpAt)) found.push({ problem: 'cold', item: part.name });
    if (isSpoiled(world, order, part.prepBatch)) found.push({ problem: 'salty', item: part.name });
    if (DELICATE.has(part.name) && isSpoiled(world, order, part.rack)) found.push({ problem: 'strange', item: part.name });
  }
  if (found.length === 0 || !world.random.chance(0.85)) return;

  const { problem, item } = world.random.pick(found);
  const complaint = {
    id: world.nextId(),
    table: order.table,
    orderId: order.id,
    text: world.random.pick(WORDS[problem])(item),
    at: world.now + world.random.between(1, 3),
  };
  world.records.complaints.push(complaint);
  world.complaintCauses.push({ complaintId: complaint.id, cause: world.trueCause(order.id) });
}

function isCold(world: World, order: Order, part: Component, pickedUpAt: Minutes): boolean {
  if (!part.hot || part.finishedAt === null) return false;
  const lampWorks = !world.isActive('heat-lamp-fails', pickedUpAt);
  if (!lampWorks) world.blame('heat-lamp-fails', order.id);
  const served = servedTemperature(pickedUpAt - part.finishedAt, world.now - pickedUpAt, lampWorks);
  return served < world.random.between(50, 55);
}

function isSpoiled(world: World, order: Order, label: string | null): boolean {
  const cause = label === null ? undefined : world.spoiled.get(label);
  if (cause) world.blame(cause, order.id);
  return cause !== undefined;
}
