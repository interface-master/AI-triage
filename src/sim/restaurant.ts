import type { Evening } from '../records/types';
import { createDishwasher, createMaintenance, createPrepCook, createPurchasing } from '../roles/back-of-house';
import { createExpediter } from '../roles/expediter';
import { createBusser, createHost } from '../roles/front-of-house';
import { createGrill } from '../roles/grill';
import { createOrderSystem } from '../roles/order-system';
import { createSaute } from '../roles/saute';
import { createBartender, createColdStation, createFry, createPastry } from '../roles/simple-stations';
import { createWaiter } from '../roles/waiter';
import { lastsAllEvening, type CauseId, type Culprits, type Failure } from './causes';
import { Random } from './random';
import { ROLES, type RoleName } from './types';
import { World, type Role } from './world';

export interface EveningOptions {
  seed: number;
  /** What to break. Leave out for a calm evening. */
  cause?: CauseId;
  /** Which equipment is at fault in this restaurant, where it differs from the usual. */
  culprits?: Culprits;
  /** Break exactly these things at these times, instead of one cause at a time picked from the seed. */
  failures?: Failure[];
  /** Minutes until the host stops seating. */
  closesAt?: number;
}

/** Runs one evening from opening to the last cleared table. */
export function runEvening({ seed, cause, culprits = {}, failures: planned, closesAt = 180 }: EveningOptions): Evening {
  const random = new Random(seed);
  const failures: Failure[] = planned ?? (cause ? [{ ...planFailure(cause, random, closesAt), ...(culprits[cause] && { culprit: culprits[cause] }) }] : []);

  const staff: Record<RoleName, Role> = {
    host: createHost(),
    waiter: createWaiter(),
    bartender: createBartender(),
    busser: createBusser(),
    grill: createGrill(),
    saute: createSaute(),
    fry: createFry(),
    'cold-station': createColdStation(),
    pastry: createPastry(),
    'prep-cook': createPrepCook(),
    dishwasher: createDishwasher(),
    expediter: createExpediter(),
    purchasing: createPurchasing(),
    maintenance: createMaintenance(),
    'order-system': createOrderSystem(),
  };

  const world = new World(random, closesAt, staff, failures);
  for (const role of ROLES) world.send(role, { type: 'open' });
  world.run();

  return {
    records: world.records,
    answerKey: { seed, failures, complaintCauses: world.complaintCauses },
  };
}

function planFailure(cause: CauseId, random: Random, closesAt: number): Failure {
  if (lastsAllEvening(cause)) return { cause, startsAt: 0, endsAt: closesAt * 2 };
  const startsAt = random.between(30, 60);
  return { cause, startsAt, endsAt: startsAt + random.between(60, 90) };
}
