import type { Course, Dish, Minutes, Order } from '../sim/types';
import type { Role } from '../sim/world';

/** Turns the waiter's order into one ticket per station, timed so each course finishes together. */
export function createOrderSystem(): Role {
  return (message, world) => {
    if (message.type !== 'order-entered') return;
    const { order } = message;
    const due = dueTimes(order, world.random.between(20, 26));

    for (const dish of order.dishes) {
      world.records.orders.push({
        orderId: order.id, dishId: dish.id, table: order.table, seat: dish.seat, dish: dish.name,
        course: dish.course, waiterNote: dish.note, enteredAt: order.enteredAt,
        terminal: order.terminal, pager: order.pager,
      });
      for (const component of dish.components) {
        component.dueAt = due[dish.course];
        component.note = dish.note;
        world.records.tickets.push({
          componentId: component.id, dishId: dish.id, orderId: order.id, station: component.station,
          item: component.name, note: component.note, dueAt: component.dueAt,
          ...component.source,
        });
        world.send(component.station, { type: 'make', order, dish, component });
      }
    }
  };
}

function dueTimes(order: Order, betweenCourses: Minutes): Record<Course, Minutes> {
  const slowest = (course: Course): Minutes =>
    Math.max(0, ...order.dishes.filter((d: Dish) => d.course === course).flatMap((d) => d.components.map((c) => c.cookMinutes)));
  const has = (course: Course): boolean => order.dishes.some((d) => d.course === course);

  const drinks = order.enteredAt + slowest('drinks') + 1;
  const starter = order.enteredAt + slowest('starter') + 3;
  const main = has('starter') ? starter + betweenCourses : order.enteredAt + slowest('main') + 4;
  return { drinks, starter, main, dessert: main + betweenCourses + 5 };
}
