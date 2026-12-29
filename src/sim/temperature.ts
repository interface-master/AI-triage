import type { Minutes } from './types';

const FRESH = 74;
const COLD_PLATE_TAKES = 17;
const UNDER_LAMP = { settlesAt: 30, rate: 0.06 };
const LAMP_OFF = { settlesAt: 20, rate: 0.2 };
const CARRIED = { settlesAt: 22, rate: 0.1 };

/** How warm hot food is when it reaches the table, in Celsius. */
export function servedTemperature(waitingOnPass: Minutes, carried: Minutes, lampWorks = true, plateWarm = true): number {
  const atPickup = cool(plateWarm ? FRESH : FRESH - COLD_PLATE_TAKES, waitingOnPass, lampWorks ? UNDER_LAMP : LAMP_OFF);
  return cool(atPickup, carried, CARRIED);
}

function cool(from: number, minutes: Minutes, place: { settlesAt: number; rate: number }): number {
  return place.settlesAt + (from - place.settlesAt) * Math.exp(-place.rate * Math.max(0, minutes));
}
