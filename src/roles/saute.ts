import { createStation, usualTime } from './station';

export const createSaute = () =>
  createStation('saute', {
    capacity: 24,
    cookingTime: (component, order, world) => {
      const usual = usualTime(component, order, world);
      const late = world.isBroken('saute-runs-late', order.id) || world.isBroken('burner-runs-cold', order.id, component.source.burner);
      return late ? usual + world.random.between(9, 15) : usual;
    },
  });
