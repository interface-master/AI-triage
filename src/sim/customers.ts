import { servedTemperature } from './temperature';
import type { Component, Course, Minutes, Order } from './types';
import type { World } from './world';

type Problem = 'cold' | 'salty' | 'strange';

/** Off flavours are easy to taste in these, and hidden by stronger ones in the rest. */
export const DELICATE = new Set(['house red', 'gin sour', 'lemonade', 'soup', 'salad', 'ice cream', 'tart']);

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
  const found: { problem: Problem; item: string; seat: number }[] = [];
  const parts = order.dishes.filter((dish) => dish.course === course)
    .flatMap((dish) => dish.components.map((part) => ({ part, seat: dish.seat })));
  for (const { part, seat } of parts) {
    const { prepBatch, rack, lot } = part.source;
    if (isCold(world, order, part, pickedUpAt)) found.push({ problem: 'cold', item: part.name, seat });
    if (isSpoiled(world, order, prepBatch) || isOverSalted(world, order, part)) found.push({ problem: 'salty', item: part.name, seat });
    if (DELICATE.has(part.name) && (isSpoiled(world, order, rack) || isSpoiled(world, order, lot) || isTainted(world, order, part))) {
      found.push({ problem: 'strange', item: part.name, seat });
    }
  }
  if (found.length === 0 || !world.random.chance(0.85)) return;

  const { problem, item, seat } = world.random.pick(found);
  const complaint = {
    id: world.nextId(),
    table: order.table,
    seat,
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
  const plateWarm = !world.isBroken('plates-stored-cold', order.id, part.source.shelf);
  const served = servedTemperature(pickedUpAt - part.finishedAt, world.now - pickedUpAt, lampWorks, plateWarm);
  return served < world.random.between(50, 55);
}

/** Sauté seasons as it cooks, so the time it finished is what counts. */
function isOverSalted(world: World, order: Order, part: Component): boolean {
  const salted = part.station === 'saute' && part.finishedAt !== null && world.isActive('saute-over-salts', part.finishedAt);
  if (salted) world.blame('saute-over-salts', order.id);
  return salted;
}

/** Fresh stock turns in a warm fridge, and cleaning spray settles on dishes stored beside it. */
function isTainted(world: World, order: Order, part: Component): boolean {
  const turned = part.source.lot !== null && part.finishedAt !== null && world.isActive('fridge-runs-warm', part.finishedAt);
  if (turned) world.blame('fridge-runs-warm', order.id);
  return turned || world.isBroken('cleaner-reaches-shelf', order.id, part.source.shelf);
}

function isSpoiled(world: World, order: Order, label: string | null): boolean {
  const cause = label === null ? undefined : world.spoiled.get(label);
  if (cause) world.blame(cause, order.id);
  return cause !== undefined;
}
