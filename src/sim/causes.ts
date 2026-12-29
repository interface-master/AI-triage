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
