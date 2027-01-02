import { SEARCHES, type Search } from '../clerk/look-up';
import { CAUSE_IDS, isCauseId, type CauseId } from '../sim/causes';

export function wholeNumber(value: string, name: string, minimum: number): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < minimum) throw new Error(`--${name} must be a whole number, ${minimum} or more`);
  return number;
}

export function causeOption(value: string | undefined): CauseId | undefined {
  if (value === undefined || value === 'none') return undefined;
  if (!isCauseId(value)) throw new Error(`Unknown cause "${value}". Choose none, ${CAUSE_IDS.join(', ')}`);
  return value;
}

export function fail(error: unknown): void {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

export function searchNamed(value: string): Search {
  if (!SEARCHES.includes(value as Search)) throw new Error(`--search must be one of: ${SEARCHES.join(', ')}`);
  return value as Search;
}
