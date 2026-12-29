import { createStation, justInTime } from './station';

export const createGrill = () =>
  createStation('grill', {
    capacity: 10,
    plannedStart: (component, order, world) => {
      const onTime = justInTime(component);
      // Only orders with time in hand can be cooked too early.
      if (onTime - world.now < 10) return onTime;
      const early = world.isBroken('grill-starts-early', order.id) || world.isBroken('terminal-fires-early', order.id, order.terminal);
      return early ? onTime - world.random.between(10, 18) : onTime;
    },
  });
