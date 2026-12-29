import { createStation, usualTime } from './station';

export const createSaute = () =>
  createStation('saute', {
    capacity: 24,
    cookingTime: (component, order, world) => {
      const usual = usualTime(component, order, world);
      return world.isBroken('saute-runs-late', order.id) ? usual + world.random.between(9, 15) : usual;
    },
  });
