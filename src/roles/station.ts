import type { Component, Minutes, Order, StationName } from '../sim/types';
import type { Role, World } from '../sim/world';

interface StationOptions {
  /** How many things the station can cook at once. */
  capacity: number;
  /** When the station would like to start. Defaults to just in time for the due time. */
  plannedStart?: (component: Component, order: Order, world: World) => Minutes;
  /** How long cooking takes. Defaults to the recipe time, give or take a little. */
  cookingTime?: (component: Component, order: Order, world: World) => Minutes;
}

export const justInTime = (component: Component): Minutes => component.dueAt - component.cookMinutes;
export const usualTime = (component: Component, _order: Order, world: World): Minutes =>
  component.cookMinutes * world.random.between(0.95, 1.05);

/** Every cooking station works the same way. Failures change when it starts or how long it takes. */
export function createStation(name: StationName, options: StationOptions): Role {
  const { capacity, plannedStart = justInTime, cookingTime = usualTime } = options;
  const freeAt: Minutes[] = Array.from({ length: capacity }, () => 0);

  return (message, world) => {
    if (message.type === 'make') {
      const startsAt = Math.max(world.now, plannedStart(message.component, message.order, world));
      world.send(name, { ...message, type: 'start-cooking' }, startsAt - world.now);
      return;
    }
    if (message.type !== 'start-cooking') return;

    const { order, dish, component } = message;
    const soonest = freeAt.indexOf(Math.min(...freeAt));
    const startsAt = Math.max(world.now, freeAt[soonest] as Minutes);
    const finishesAt = startsAt + cookingTime(component, order, world);
    freeAt[soonest] = finishesAt;
    component.finishedAt = finishesAt;

    const where = { role: name, table: order.table, orderId: order.id, course: dish.course, componentId: component.id };
    world.log({ ...where, event: 'started' }, startsAt);
    world.log({ ...where, event: 'finished' }, finishesAt);
    world.send('expediter', { type: 'component-done', order, dish }, finishesAt - world.now);
  };
}
