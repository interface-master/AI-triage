import { BASES, INGREDIENTS } from '../sim/menu';
import type { Role, World } from '../sim/world';

const RACK_SIZE = 20;

/** Receives one delivery of each ingredient before opening. */
export function createPurchasing(): Role {
  return (message, world) => {
    if (message.type !== 'open') return;
    for (const ingredient of INGREDIENTS) {
      supply(world, 'purchasing', 'lot', ingredient, `lot:${ingredient}`, `${ingredient.toUpperCase()}-${world.random.integer(100, 999)}`);
    }
  };
}

const BATCH_LASTS = 45;

/** Makes seasoning mix in batches. Several stations use the same batch. */
export function createPrepCook(): Role {
  let batch = 0;
  return (message, world) => {
    if (message.type !== 'open') return;
    batch += 1;
    for (const base of BASES) {
      const label = `${base.toUpperCase().replaceAll(' ', '-')}-${batch}`;
      supply(world, 'prep-cook', 'prep-batch', base, `base:${base}`, label);
      if (world.isActive('prep-doubles-salt')) world.spoiled.set(label, 'prep-doubles-salt');
    }
    if (world.now + BATCH_LASTS < world.closesAt) world.send('prep-cook', { type: 'open' }, BATCH_LASTS);
  };
}

/** Washes returned dishes a rack at a time. Every plate and glass comes from a rack. */
export function createDishwasher(): Role {
  let racks = 0;
  let dirty = 0;
  const wash = (world: World): void => {
    racks += 1;
    const label = `RACK-${racks}`;
    supply(world, 'dishwasher', 'rack', 'dishes and glasses', `rack:${((racks - 1) % 3) + 1}`, label);
    if (world.isActive('dishwasher-skips-rinse')) world.spoiled.set(label, 'dishwasher-skips-rinse');
  };
  return (message, world) => {
    if (message.type === 'open') for (let i = 0; i < 3; i++) wash(world);
    if (message.type === 'dishes-returned') {
      dirty += message.count;
      while (dirty >= RACK_SIZE) {
        dirty -= RACK_SIZE;
        wash(world);
      }
    }
  };
}

/** Writes down fridge and heat lamp temperatures every 15 minutes. */
export function createMaintenance(): Role {
  return (message, world) => {
    if (message.type !== 'open' && message.type !== 'check-equipment') return;
    const read = (equipment: string, celsius: number): void => {
      world.records.readings.push({ equipment, celsius: Math.round(celsius * 10) / 10, at: world.now });
    };
    read('walk-in fridge', world.random.between(2.5, 4));
    read('heat lamp', world.isActive('heat-lamp-fails') ? world.random.between(22, 28) : world.random.between(58, 63));
    if (world.now < world.closesAt) world.send('maintenance', { type: 'check-equipment' }, 15);
  };
}

function supply(
  world: World, role: 'purchasing' | 'prep-cook' | 'dishwasher',
  kind: 'lot' | 'prep-batch' | 'rack', item: string, key: string, label: string,
): void {
  world.stock.set(key, label);
  world.records.supplies.push({ role, kind, label, item, at: world.now });
}
