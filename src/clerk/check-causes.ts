import type { RoleName } from '../sim/types';
import type { AskModel } from './agent';
import { findSimilar } from './look-up';
import { describeTonight } from './prompt';
import { describeBriefly } from './timings';
import type { CaseView, Incident } from './views';

/** One cause that similar past tickets suggest. */
export interface PossibleCause { solvedBy: RoleName; resolution: string; sign: string; tickets: number }

const CHECK_SCHEMA = {
  type: 'object',
  properties: { evidence: { type: 'string' }, fits: { type: 'string', enum: ['yes', 'no', 'unclear'] } },
  required: ['evidence', 'fits'],
  propertyOrdering: ['evidence', 'fits'],
};

/** The different causes among the similar tickets, most common first. */
export function possibleCauses(view: CaseView): PossibleCause[] {
  if (!view.logs || !view.tickets) return [];
  const causes = new Map<string, PossibleCause>();
  for (const { solvedBy, resolution, sign } of findSimilar({ complaint: view.complaint, logs: view.logs }, view.tickets.past)) {
    const cause = causes.get(resolution) ?? { solvedBy, resolution, sign, tickets: 0 };
    cause.tickets += 1;
    causes.set(resolution, cause);
  }
  return [...causes.values()].sort((a, b) => b.tickets - a.tickets);
}

/**
 * Asks about one possible cause at a time, so that a small model has only one thing to compare.
 * Returns notes for the final decision. The model does the checking, and code only takes it through the list.
 */
export async function checkCauses(view: CaseView, ask: AskModel): Promise<string> {
  const { complaint, logs, tickets } = view;
  if (!logs || !tickets) return '';
  const notes: string[] = [];
  for (const cause of possibleCauses(view)) {
    const { evidence, fits } = readCheck(await ask(writeCheck({ complaint, logs }, tickets.tonight, cause), CHECK_SCHEMA));
    notes.push(`- ${cause.solvedBy}: ${cause.resolution} Does it fit? ${fits}. ${evidence}`);
  }
  return `# Checks of each possible cause
Each cause from the similar tickets was checked against tonight's records. The checks can be wrong.

${notes.join('\n')}`;
}

export function writeCheck(incident: Incident, tonight: Incident[], { resolution, sign }: PossibleCause): string {
  return `You handle complaints at a restaurant. Check whether one possible cause fits tonight's records.

# This complaint
${describeBriefly(incident)}

${describeTonight(tonight, incident.complaint.at)}

# Possible cause
${resolution}
What gave it away last time: ${sign}

Compare what gave it away last time with this complaint first, then with the others tonight. Some records may be missing.
Give the evidence for or against in one or two sentences, naming the records you used. Then say whether it fits: yes, no or unclear.`;
}

/** A check we can't read is no reason to stop. The final decision still has everything else. */
function readCheck(text: string): { evidence: string; fits: string } {
  try {
    const { evidence, fits } = JSON.parse(text) as { evidence?: unknown; fits?: unknown };
    if (typeof evidence === 'string' && (fits === 'yes' || fits === 'no' || fits === 'unclear')) return { evidence, fits };
  } catch { /* Not JSON. */ }
  return { evidence: 'This could not be checked.', fits: 'unclear' };
}
