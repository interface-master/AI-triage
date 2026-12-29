import { tasteCourse } from '../sim/customers';
import { MENU, type Recipe } from '../sim/menu';
import type { Course, Dish, Order } from '../sim/types';
import type { Role, World } from '../sim/world';

/** Takes orders, then collects each course when called and carries it to the table. */
export function createWaiter(): Role {
  const coursesLeft = new Map<number, number>();

  return (message, world) => {
    if (message.type === 'party-seated') {
      const thinking = world.random.between(4, 9);
      const order = takeOrder(world, message.table, message.partySize, world.now + thinking);
      coursesLeft.set(order.id, new Set(order.dishes.map((dish) => dish.course)).size);
      world.send('order-system', { type: 'order-entered', order }, thinking);
      return;
    }

    if (message.type === 'course-called') {
      const { order, course } = message;
      const collecting = world.random.between(0.5, 1.8);
      const carrying = world.random.between(0.5, 1);
      const pickedUpAt = world.now + collecting;
      world.log(waiterEvent(order, course, 'picked-up'), pickedUpAt);
      world.send('waiter', { type: 'course-delivered', order, course, pickedUpAt }, collecting + carrying);
      return;
    }

    if (message.type === 'course-delivered') {
      const { order, course, pickedUpAt } = message;
      world.log(waiterEvent(order, course, 'delivered'));
      tasteCourse(world, order, course, pickedUpAt);

      const left = (coursesLeft.get(order.id) ?? 1) - 1;
      coursesLeft.set(order.id, left);
      if (left === 0) world.send('busser', { type: 'table-finished', table: order.table }, world.random.between(12, 20));
    }
  };
}

const waiterEvent = (order: Order, course: Course, event: 'picked-up' | 'delivered') =>
  ({ role: 'waiter' as const, event, table: order.table, orderId: order.id, course, componentId: null });

function takeOrder(world: World, table: number, partySize: number, enteredAt: number): Order {
  const { random } = world;
  const order: Order = { id: world.nextId(), table, partySize, enteredAt, dishes: [] };
  const wantsStarters = random.chance(0.7);
  const wantsDessert = random.chance(0.4);

  for (let seat = 1; seat <= partySize; seat++) {
    order.dishes.push(plate(world, order, 'drinks', seat));
    if (wantsStarters) order.dishes.push(plate(world, order, 'starter', seat));
    order.dishes.push(plate(world, order, 'main', seat));
    if (wantsDessert) order.dishes.push(plate(world, order, 'dessert', seat));
  }
  return order;
}

function plate(world: World, order: Order, course: Course, seat: number): Dish {
  const { random, stock } = world;
  const recipe: Recipe = random.pick(MENU.filter((item) => item.course === course));
  const dishId = world.nextId();
  return {
    id: dishId, orderId: order.id, name: recipe.name, course, seat,
    note: recipe.notes && random.chance(0.6) ? random.pick(recipe.notes) : null,
    components: recipe.parts.map((part) => ({
      id: world.nextId(), dishId, name: part.name, station: part.station,
      cookMinutes: part.cookMinutes, hot: part.hot, note: null, dueAt: 0, finishedAt: null,
      lot: (part.ingredient && stock.get(`lot:${part.ingredient}`)) ?? null,
      prepBatch: (part.base && stock.get(`base:${part.base}`)) ?? null,
      rack: stock.get(`rack:${random.integer(1, 3)}`) ?? null,
    })),
  };
}
