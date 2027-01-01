import type { RoleName } from './types';

interface Cause {
  /** Who can fix it, and so who should get the ticket. */
  role: RoleName;
  /** What happened, as written when a ticket is closed. */
  summary: string;
  /** What gave it away, as written when a ticket is closed. */
  sign: string;
  /** The one piece of equipment or supply at fault. In one restaurant it is the same one every time, so past tickets are worth reading. */
  culprit?: string;
  /** Already wrong when the restaurant opens, instead of starting part way through. */
  allEvening?: boolean;
  /** Never happened before the new-failure experiment, so it is left out of every earlier run, history and lesson. */
  isNew?: boolean;
}

/** Everything we can break. The clerk never sees which one we picked. */
export const CAUSES = {
  // The logs point at the right role.
  'grill-starts-early': {
    role: 'grill',
    summary: 'The grill cooked long before the rest of the order was due.',
    sign: 'The grill finished early on orders from every terminal.',
  },
  'saute-runs-late': {
    role: 'saute',
    summary: 'Sauté fell behind, so finished plates waited for the side or sauce.',
    sign: 'Sauté was late on every burner, not just one.',
  },
  'expediter-overwhelmed': {
    role: 'expediter',
    summary: 'Complete orders sat on the pass because nobody called the waiter.',
    sign: 'The plates were complete, but the call came minutes later.',
  },
  'waiter-picks-up-late': {
    role: 'waiter',
    summary: 'Waiters were slow to collect plates after being called.',
    sign: "Pickups were slow with every pager, so it wasn't the equipment.",
  },
  'heat-lamp-fails': {
    role: 'maintenance',
    summary: 'The heat lamp over the pass was off, so plates cooled quickly while they waited.',
    sign: 'The heat lamp reading was below 30 degrees.',
  },
  'saute-over-salts': {
    role: 'saute',
    summary: 'Sauté salted its own dishes twice.',
    sign: "Only sauté's dishes were salty, whichever tub the seasoning came from.",
  },

  // The logs are quiet, or point at the wrong role. Each one looks like a failure above.
  'terminal-fires-early': {
    role: 'order-system',
    culprit: 'terminal-3',
    summary: 'Terminal 3 told the grill to start too early.',
    sign: 'Every early order came from terminal-3. The grill started when its ticket said to.',
  },
  'burner-runs-cold': {
    role: 'maintenance',
    culprit: 'burner-2',
    summary: 'Burner 2 was not getting hot, so sauté could not finish on time.',
    sign: 'The late sides were all cooked on burner-2. The other burners were on time.',
  },
  'pager-fails': {
    role: 'maintenance',
    culprit: 'pager-4',
    summary: 'Pager 4 was not buzzing, so the waiter never knew the plates were ready.',
    sign: 'The late pickups were all tables holding pager-4. The waiter was never buzzed.',
  },
  'plates-stored-cold': {
    role: 'busser',
    culprit: 'shelf-3',
    summary: 'Clean plates were stacked on shelf 3 beside the freezer, and chilled the food.',
    sign: 'The timings were fine. The cold food was all on plates from shelf-3.',
  },
  'prep-doubles-salt': {
    role: 'prep-cook',
    culprit: 'tub-B',
    summary: 'The seasoning mix in tub B had twice the salt.',
    sign: 'Salty dishes from different stations all used seasoning from tub-B.',
  },
  'dishwasher-skips-rinse': {
    role: 'dishwasher',
    culprit: 'washer-2',
    summary: 'Washer 2 skipped the rinse and left detergent on dishes and glasses.',
    sign: 'The strange-tasting items were all served from racks out of washer-2.',
  },
  'supplier-sends-old-stock': {
    role: 'purchasing',
    culprit: 'Lakeside',
    summary: 'The Lakeside delivery was past its best.',
    allEvening: true,
    sign: 'Everything that tasted off was made with stock from Lakeside.',
  },

  // New failures. The first two show up in the logs. The others look like a failure above.
  'fry-runs-late': {
    role: 'fry',
    isNew: true,
    summary: 'The fry station fell behind, so finished plates waited for the fries.',
    sign: 'Fried items were late on every order, while the other stations were on time.',
  },
  'fridge-runs-warm': {
    role: 'maintenance',
    isNew: true,
    summary: 'The walk-in fridge was not cooling, so fresh ingredients started to turn.',
    sign: 'The walk-in fridge was reading above 10 degrees. Stock from every supplier tasted off.',
  },
  'terminal-sends-late': {
    role: 'order-system',
    isNew: true,
    culprit: 'terminal-2',
    summary: 'Terminal 2 sent its tickets to sauté late, so the sides could not finish on time.',
    sign: 'Sauté was only late on orders from terminal-2. Every burner was fine.',
  },
  'cleaner-reaches-shelf': {
    role: 'busser',
    isNew: true,
    culprit: 'shelf-4',
    summary: 'Clean dishes were stacked on shelf 4 beside the cleaning cupboard, and spray settled on them.',
    sign: 'The strange-tasting items were all served on dishes from shelf-4, whichever washer cleaned them.',
  },
} as const satisfies Record<string, Cause>;

export type CauseId = keyof typeof CAUSES;
const isNew = (id: CauseId): boolean => (CAUSES[id] as Cause).isNew ?? false;
/** The failures in every ordinary run. Keep this list as it is, or every earlier result changes. */
export const CAUSE_IDS = (Object.keys(CAUSES) as CauseId[]).filter((id) => !isNew(id));
/** Failures that the restaurant, its ticket history and the first LoRA have never seen. */
export const NEW_CAUSE_IDS = (Object.keys(CAUSES) as CauseId[]).filter(isNew);

/** Is this tied to one piece of equipment or supply, which only ticket history can point to? */
export const hasCulprit = (id: CauseId): boolean => culpritOf(id) !== undefined;
export const CULPRIT_CAUSE_IDS = CAUSE_IDS.filter(hasCulprit);

/** Which equipment is at fault in one restaurant, where it differs from the usual. */
export type Culprits = Partial<Record<CauseId, string>>;

export function culpritOf(cause: CauseId, culprits: Culprits = {}): string | undefined {
  return culprits[cause] ?? (CAUSES[cause] as Cause).culprit;
}

/** How a ticket is closed in one restaurant, naming the equipment that is at fault there. */
export function closingNotes(cause: CauseId, culprits: Culprits = {}): { role: RoleName; summary: string; sign: string } {
  const { role, summary, sign, culprit } = CAUSES[cause] as Cause;
  const actual = culpritOf(cause, culprits);
  if (!culprit || !actual || actual === culprit) return { role, summary, sign };
  // Summaries write "Pager 4" or "shelf 3" where the logs write "pager-4" and "shelf-3".
  const spoken = (name: string): string => name.replace('-', ' ');
  const capital = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);
  const rename = (text: string): string => text
    .replaceAll(culprit, actual)
    .replaceAll(spoken(culprit), spoken(actual))
    .replaceAll(capital(spoken(culprit)), capital(spoken(actual)));
  return { role, summary: rename(summary), sign: rename(sign) };
}

export function isCauseId(value: string): value is CauseId {
  return Object.hasOwn(CAUSES, value);
}

/** One thing going wrong for part of the evening. */
export interface Failure {
  cause: CauseId;
  startsAt: number;
  endsAt: number;
  /** The equipment at fault, when it isn't the usual one. */
  culprit?: string;
}

export function lastsAllEvening(cause: CauseId): boolean {
  return (CAUSES[cause] as Cause).allEvening ?? false;
}
