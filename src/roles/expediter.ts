import type { Course, Order } from '../sim/types';
import type { Role } from '../sim/world';

/** Waits until every part of a course is ready, checks it, then calls the waiter. */
export function createExpediter(): Role {
  const partsReady = new Map<string, number>();

  return (message, world) => {
    if (message.type !== 'component-done') return;
    const { order, dish } = message;
    const { course } = dish;

    const key = `${order.id}/${course}`;
    const ready = (partsReady.get(key) ?? 0) + 1;
    partsReady.set(key, ready);
    if (ready < partsInCourse(order, course)) return;

    let checking = world.random.between(0.3, 0.8);
    if (world.isBroken('expediter-overwhelmed', order.id)) checking += world.random.between(9, 15);
    world.log({ role: 'expediter', event: 'called', table: order.table, orderId: order.id, course, componentId: null }, world.now + checking);
    world.send('waiter', { type: 'course-called', order, course }, checking);
  };
}

function partsInCourse(order: Order, course: Course): number {
  return order.dishes
    .filter((dish) => dish.course === course)
    .reduce((total, dish) => total + dish.components.length, 0);
}
