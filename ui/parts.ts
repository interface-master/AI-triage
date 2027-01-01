import { CAUSE_IDS, CULPRIT_CAUSE_IDS, type CauseId } from '../src/sim/causes';
import type { RoleName } from '../src/sim/types';

export type Place = RoleName | 'guests' | 'clerk';

export const NAMES: Record<Place, string> = {
  host: 'Host', waiter: 'Waiter', bartender: 'Bartender', busser: 'Busser', grill: 'Grill', saute: 'Sauté', fry: 'Fry',
  'cold-station': 'Cold station', pastry: 'Pastry', 'prep-cook': 'Prep cook', dishwasher: 'Dishwasher', expediter: 'Expediter',
  purchasing: 'Purchasing', maintenance: 'Maintenance', 'order-system': 'Order system', guests: 'Guests', clerk: 'Clerk',
};

/** What each break is called on its button, and where on the map it happens. */
export const BREAKS: Record<CauseId, { label: string; at: Place }> = {
  'grill-starts-early': { label: 'Grill starts too early', at: 'grill' },
  'saute-runs-late': { label: 'Sauté falls behind', at: 'saute' },
  'expediter-overwhelmed': { label: 'Expediter forgets to call', at: 'expediter' },
  'waiter-picks-up-late': { label: 'Waiter is slow to collect', at: 'waiter' },
  'heat-lamp-fails': { label: 'Heat lamp goes off', at: 'expediter' },
  'saute-over-salts': { label: 'Sauté salts everything twice', at: 'saute' },
  'terminal-fires-early': { label: 'Terminal 3 tells the grill to start early', at: 'order-system' },
  'burner-runs-cold': { label: 'Burner 2 runs cold', at: 'saute' },
  'pager-fails': { label: 'Pager 4 stops buzzing', at: 'waiter' },
  'plates-stored-cold': { label: 'Shelf 3 plates get stored cold', at: 'dishwasher' },
  'prep-doubles-salt': { label: 'Tub B gets double salt', at: 'prep-cook' },
  'dishwasher-skips-rinse': { label: 'Washer 2 skips the rinse', at: 'dishwasher' },
  'supplier-sends-old-stock': { label: 'Lakeside sends old stock', at: 'purchasing' },
  // Not offered as buttons yet. The map can't draw their trouble.
  'fry-runs-late': { label: 'Fry falls behind', at: 'fry' },
  'fridge-runs-warm': { label: 'Walk-in fridge runs warm', at: 'maintenance' },
  'terminal-sends-late': { label: 'Terminal 2 sends sauté its tickets late', at: 'order-system' },
  'cleaner-reaches-shelf': { label: 'Cleaning spray reaches shelf 4', at: 'dishwasher' },
};

export const CLEAR = CAUSE_IDS.filter((id) => !CULPRIT_CAUSE_IDS.includes(id));
export const MISLEADING = CULPRIT_CAUSE_IDS;

/** The equipment drawn inside a component, by the names used in the logs. */
export const EQUIPMENT: Partial<Record<Place, { id: string; short: string }[]>> = {
  'order-system': [1, 2, 3, 4].map((n) => ({ id: `terminal-${n}`, short: `Terminal ${n}` })),
  waiter: [1, 2, 3, 4, 5].map((n) => ({ id: `pager-${n}`, short: `P${n}` })),
  saute: [1, 2, 3, 4].map((n) => ({ id: `burner-${n}`, short: `B${n}` })),
  expediter: [{ id: 'heat-lamp', short: 'Heat lamp' }],
  'prep-cook': ['A', 'B', 'C'].map((n) => ({ id: `tub-${n}`, short: `Tub ${n}` })),
  dishwasher: [...[1, 2].map((n) => ({ id: `washer-${n}`, short: `W${n}` })), ...[1, 2, 3, 4].map((n) => ({ id: `shelf-${n}`, short: `S${n}` }))],
  purchasing: ['Northfield', 'Lakeside', 'Harbour'].map((id) => ({ id, short: id })),
};
