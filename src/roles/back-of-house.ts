import { BASES, INGREDIENTS } from '../sim/menu';
import type { Role, World } from '../sim/world';

const RACK_SIZE = 12;
const RACKS_IN_USE = 6;
const BATCH_LASTS = 30;
const SUPPLIERS = ['Northfield', 'Lakeside', 'Harbour'];
const TUBS = ['tub-A', 'tub-B', 'tub-C'];

/** Receives each ingredient from every supplier before opening. */
export function createPurchasing(): Role {
  return (message, world) => {
    if (message.type !== 'open') return;
    for (const ingredient of INGREDIENTS) {
      world.stock.set(ingredient, SUPPLIERS.map((supplier) => {
        const lot = `${ingredient.toUpperCase()}-${world.random.integer(100, 999)}`;
        if (world.isBrokenSupply('supplier-sends-old-stock', supplier)) world.spoiled.set(lot, 'supplier-sends-old-stock');
        record(world, 'purchasing', 'lot', lot, `${ingredient} from ${supplier}`);
        return { supplier, lot };
      }));
    }
  };
}

/** Mixes a fresh batch in each tub every half hour. Several stations use the same tubs. */
export function createPrepCook(): Role {
  let batch = 0;
  return (message, world) => {
    if (message.type !== 'open') return;
    for (const base of BASES) {
      world.stock.set(base, TUBS.map((tub) => {
        const prepBatch = `MIX-${++batch}`;
        if (world.isBrokenSupply('prep-doubles-salt', tub)) world.spoiled.set(prepBatch, 'prep-doubles-salt');
        record(world, 'prep-cook', 'prep-batch', prepBatch, `${base} in ${tub}`);
        return { tub, prepBatch };
      }));
    }
    if (world.now + BATCH_LASTS < world.closesAt) world.send('prep-cook', { type: 'open' }, BATCH_LASTS);
  };
}

/** Washes returned dishes a rack at a time in one of two washers. Every plate and glass comes from a rack. */
export function createDishwasher(): Role {
  let racks = 0;
  let dirty = 0;
  const wash = (world: World): void => {
    racks += 1;
    const rack = `RACK-${racks}`;
    const washer = `washer-${(racks % 2) + 1}`;
    const shelf = `shelf-${world.random.integer(1, 4)}`;
    if (world.isBrokenSupply('dishwasher-skips-rinse', washer)) world.spoiled.set(rack, 'dishwasher-skips-rinse');
    record(world, 'dishwasher', 'rack', rack, `dishes from ${washer}, stored on ${shelf}`);
    world.stock.set('racks', [...(world.stock.get('racks') ?? []), { rack, washer, shelf }].slice(-RACKS_IN_USE));
  };
  return (message, world) => {
    if (message.type === 'open') for (let i = 0; i < RACKS_IN_USE; i++) wash(world);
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
    read('walk-in fridge', world.isActive('fridge-runs-warm') ? world.random.between(11, 14) : world.random.between(2.5, 4));
    read('heat lamp', world.isActive('heat-lamp-fails') ? world.random.between(22, 28) : world.random.between(58, 63));
    if (world.now < world.closesAt) world.send('maintenance', { type: 'check-equipment' }, 15);
  };
}

function record(
  world: World, role: 'purchasing' | 'prep-cook' | 'dishwasher',
  kind: 'lot' | 'prep-batch' | 'rack', label: string, item: string,
): void {
  world.records.supplies.push({ role, kind, label, item, at: world.now });
}
