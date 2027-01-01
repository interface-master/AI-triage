import { createStation, usualTime } from './station';

export const createFry = () => createStation('fry', {
  capacity: 8,
  cookingTime: (component, order, world) => {
    const usual = usualTime(component, order, world);
    return world.isBroken('fry-runs-late', order.id) ? usual + world.random.between(9, 15) : usual;
  },
});
export const createColdStation = () => createStation('cold-station', { capacity: 6 });
export const createPastry = () => createStation('pastry', { capacity: 6 });
export const createBartender = () => createStation('bartender', { capacity: 6 });
