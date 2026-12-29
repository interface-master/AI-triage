import type { RoleName } from './types';

/** Everything we can break. The clerk never sees which one we picked. */
export const CAUSES = {
  'grill-starts-early': {
    role: 'grill',
    summary: 'The grill cooks steaks and burgers long before the rest of the order is due.',
  },
  'saute-runs-late': {
    role: 'saute',
    summary: 'Sauté falls behind, so finished plates wait for the side or sauce.',
  },
  'expediter-overwhelmed': {
    role: 'expediter',
    summary: 'Complete orders sit on the pass because nobody calls the waiter.',
  },
  'heat-lamp-fails': {
    role: 'maintenance',
    summary: 'The heat lamp over the pass is off, so every plate cools quickly while it waits.',
  },
  'prep-doubles-salt': {
    role: 'prep-cook',
    summary: 'A batch of seasoning mix has twice the salt, and several stations use it.',
  },
  'dishwasher-skips-rinse': {
    role: 'dishwasher',
    summary: 'Racks of dishes and glasses come out with detergent still on them.',
  },
} as const satisfies Record<string, { role: RoleName; summary: string }>;

export type CauseId = keyof typeof CAUSES;
export const CAUSE_IDS = Object.keys(CAUSES) as CauseId[];

export function isCauseId(value: string): value is CauseId {
  return Object.hasOwn(CAUSES, value);
}

/** One thing going wrong for part of the evening. */
export interface Failure {
  cause: CauseId;
  startsAt: number;
  endsAt: number;
}
