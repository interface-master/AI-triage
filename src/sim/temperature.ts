import type { Minutes } from './types';

const FRESH = 74;
const UNDER_LAMP = { settlesAt: 30, rate: 0.06 };
const CARRIED = { settlesAt: 22, rate: 0.1 };

/** How warm hot food is when it reaches the table, in Celsius. */
export function servedTemperature(waitingOnPass: Minutes, carried: Minutes): number {
  const atPickup = cool(FRESH, waitingOnPass, UNDER_LAMP);
  return cool(atPickup, carried, CARRIED);
}

function cool(from: number, minutes: Minutes, place: { settlesAt: number; rate: number }): number {
  return place.settlesAt + (from - place.settlesAt) * Math.exp(-place.rate * Math.max(0, minutes));
}
