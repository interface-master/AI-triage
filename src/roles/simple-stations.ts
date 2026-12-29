import { createStation } from './station';

export const createFry = () => createStation('fry', { capacity: 8 });
export const createColdStation = () => createStation('cold-station', { capacity: 6 });
export const createPastry = () => createStation('pastry', { capacity: 6 });
export const createBartender = () => createStation('bartender', { capacity: 6 });
