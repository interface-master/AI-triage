import { CAUSE_IDS, CAUSES, culpritOf, hasCulprit, NEW_CAUSE_IDS, type Culprits } from '../sim/causes';
import { Random } from '../sim/random';
import type { RoleName } from '../sim/types';
import { ANSWER_SCHEMA, type Answer } from './agent';
import { pickCases, type TestCase } from './cases';
import { cluesIn, fridgeIsWarm, lampIsOff, NOT_USED, slowestRole, symptomOf } from './clues';
import { buildHistory, buildNewHistory } from './history';
import { askForJson } from './json-reply';
import { findSimilar, type Search } from './look-up';
import { recentTonight, writePrompt, type PromptOptions } from './prompt';
import { buildCase, type Incident, type PastTicket } from './views';

/** The equipment that can be at fault in a training restaurant. The usual culprits are left out, so the test on them is new to the model. */
export const TRAINING_EQUIPMENT: Culprits[] = [
  { 'terminal-fires-early': 'terminal-1', 'burner-runs-cold': 'burner-1', 'pager-fails': 'pager-1', 'plates-stored-cold': 'shelf-1', 'prep-doubles-salt': 'tub-A', 'dishwasher-skips-rinse': 'washer-1', 'supplier-sends-old-stock': 'Northfield' },
  { 'terminal-fires-early': 'terminal-2', 'burner-runs-cold': 'burner-3', 'pager-fails': 'pager-2', 'plates-stored-cold': 'shelf-2', 'prep-doubles-salt': 'tub-C', 'dishwasher-skips-rinse': 'washer-1', 'supplier-sends-old-stock': 'Harbour' },
  { 'terminal-fires-early': 'terminal-4', 'burner-runs-cold': 'burner-4', 'pager-fails': 'pager-3', 'plates-stored-cold': 'shelf-4', 'prep-doubles-salt': 'tub-A', 'dishwasher-skips-rinse': 'washer-1', 'supplier-sends-old-stock': 'Harbour' },
  { 'terminal-fires-early': 'terminal-1', 'burner-runs-cold': 'burner-3', 'pager-fails': 'pager-5', 'plates-stored-cold': 'shelf-2', 'prep-doubles-salt': 'tub-C', 'dishwasher-skips-rinse': 'washer-1', 'supplier-sends-old-stock': 'Northfield' },
];

/** The same for the new failures, for training again once they have been solved a few times. */
const NEW_EQUIPMENT: Culprits[] = [
  { 'terminal-sends-late': 'terminal-4', 'cleaner-reaches-shelf': 'shelf-2' },
  { 'terminal-sends-late': 'terminal-1', 'cleaner-reaches-shelf': 'shelf-1' },
  { 'terminal-sends-late': 'terminal-1', 'cleaner-reaches-shelf': 'shelf-1' },
  { 'terminal-sends-late': 'terminal-4', 'cleaner-reaches-shelf': 'shelf-1' },
];

export const PAST_EVENINGS = 200;
/** How many solved tickets each new failure has by the time it is no longer new. */
export const MANY_SOLVED = 30;
/** What every version in the experiment reads, with or without the past tickets. */
export const PROMPT: PromptOptions = { guide: true, timings: true };
/** Training nights and their histories use seeds no test uses. */
const FIRST_TRAINING_SEED = 100_000;
const FIRST_TRAINING_HISTORY = 1_100_000_000;
const FIRST_TRAINING_NEW_HISTORY = 1_400_000_000;
const SEEDS_PER_RESTAURANT = 10_000;

/** One solved complaint, as a chat to train on. */
export interface Lesson { messages: [{ role: 'user'; content: string }, { role: 'assistant'; content: string }] }

/**
 * Turns solved complaints into lessons: the clerk's own prompt goes in, and the right answer comes out.
 * Each restaurant has its own faulty equipment and its own past tickets, so remembering "pager-2 is bad" doesn't
 * help in the next one. What does help everywhere is checking tonight's logs against the past tickets.
 * Start from a later restaurant to get lessons that share nothing with the earlier ones.
 */
export function writeLessons(restaurants: number, perFailure: number, first = 0): Lesson[] {
  const lessons: Lesson[] = [];
  for (let i = first; i < first + restaurants; i++) {
    const culprits = TRAINING_EQUIPMENT[i % TRAINING_EQUIPMENT.length]!;
    const past = buildHistory(PAST_EVENINGS, { culprits, firstSeed: FIRST_TRAINING_HISTORY + i * SEEDS_PER_RESTAURANT });
    lessons.push(...lessonsFrom(pickCases(perFailure, FIRST_TRAINING_SEED + i * SEEDS_PER_RESTAURANT, culprits), culprits, past));
  }
  return shuffle(lessons);
}

/**
 * Lessons for training again, once each new failure has been solved many times. They cover the old failures too,
 * because the model could forget them otherwise. They use the varied search, so the model learns to choose
 * between past tickets that point at different roles.
 */
export function writeNewLessons(restaurants: number, perFailure: number, first = 0): Lesson[] {
  const lessons: Lesson[] = [];
  for (let i = first; i < first + restaurants; i++) {
    const culprits = { ...TRAINING_EQUIPMENT[i % TRAINING_EQUIPMENT.length]!, ...NEW_EQUIPMENT[i % NEW_EQUIPMENT.length]! };
    const past = [
      ...buildHistory(PAST_EVENINGS, { culprits, firstSeed: FIRST_TRAINING_HISTORY + i * SEEDS_PER_RESTAURANT }),
      ...buildNewHistory(MANY_SOLVED, { culprits, firstSeed: FIRST_TRAINING_NEW_HISTORY + i * SEEDS_PER_RESTAURANT }),
    ];
    const cases = pickCases(perFailure, FIRST_TRAINING_SEED + i * SEEDS_PER_RESTAURANT, culprits, [...CAUSE_IDS, ...NEW_CAUSE_IDS]);
    lessons.push(...lessonsFrom(cases, culprits, past, 'varied'));
  }
  return shuffle(lessons);
}

function lessonsFrom(cases: TestCase[], culprits: Culprits, past: PastTicket[], search: Search = 'usual'): Lesson[] {
  const lessons: Lesson[] = [];
  for (const solved of cases) {
    for (const tickets of [past, undefined]) {
      const answer = tickets && search === 'varied' ? weighTickets(solved, tickets) : solution(solved, culprits, tickets);
      if (!answer) continue;
      const view = buildCase(solved.records, solved.complaint, tickets ? 3 : 2, tickets);
      lessons.push({
        messages: [
          { role: 'user', content: askForJson(writePrompt(view, { ...PROMPT, search }), ANSWER_SCHEMA) },
          { role: 'assistant', content: JSON.stringify(answer) },
        ],
      });
    }
  }
  return lessons;
}

/**
 * Chooses between past tickets that blame different things, using only what the prompt shows: rule out the ones
 * whose delays looked different, then see which equipment tonight's other complaints also used.
 * Returns null when that gives the wrong answer, because the lesson would teach guessing.
 */
function weighTickets({ cause, records, complaint }: TestCase, past: PastTicket[]): Answer | null {
  const { logs, tickets } = buildCase(records, complaint, 3, past);
  const incident: Incident = { complaint, logs: logs! };
  const seen = firstLook(incident);
  const used = equipmentIn(incident);
  const alike = recentTonight(tickets!.tonight, complaint.at).filter((other) => looksLike(other, incident));

  const shown = findSimilar(incident, past, 'varied').filter((ticket) => looksLike(ticket, incident));
  const warnings = new Map<string, { found: string; ticket: PastTicket; shared: number }>();
  for (const ticket of shown) {
    const found = used.find((name) => ticket.sign.includes(name));
    if (!found) continue;
    warnings.set(ticket.sign, { found, ticket, shared: alike.filter((other) => equipmentIn(other).includes(found)).length });
  }
  // With few similar complaints tonight, sharing equipment could be chance, so one unchallenged warning is enough.
  const ranked = [...warnings.values()].filter(({ shared }) => shared >= alike.length / 2).sort((a, b) => b.shared - a.shared);
  const [best, next] = ranked;
  const answer = (role: RoleName, why: string): Answer | null => (role === CAUSES[cause].role ? { reason: `${seen} ${why}`, role } : null);

  if (best && (!next || next.shared < best.shared)) {
    const others = alike.length > 0 ? `, like ${best.shared} of ${alike.length} similar complaints tonight` : '';
    return answer(best.ticket.solvedBy, `This order used ${best.found}${others}, and a past ticket says: "${best.ticket.sign}"`);
  }
  if (best) return null;
  const plain = shown.find((ticket) => ticket.solvedBy === CAUSES[cause].role && ticket.sign === CAUSES[cause].sign);
  const why = warnings.size > 0
    ? `Most similar complaints tonight didn't use ${[...warnings.values()].map(({ found }) => found).join(' or ')}, so that isn't the cause.`
    : 'No past ticket that looks the same blames anything this order used.';
  return hasCulprit(cause) ? null : answer(CAUSES[cause].role, plain ? `${why} Another past ticket fits: "${plain.sign}"` : why);
}

/** The equipment and supplies an order used, by the names closing notes use. */
const equipmentIn = (incident: Incident): string[] => [...new Set(cluesIn(incident).values())].filter((value) => value !== NOT_USED && /[-A-Z]/.test(value));

function looksLike(one: Incident, other: Incident): boolean {
  const look = (incident: Incident): string => [
    symptomOf(incident.complaint.text),
    symptomOf(incident.complaint.text) === 'cold' ? `${slowestRole(incident.logs)} ${lampIsOff(incident.logs)}` : '',
    symptomOf(incident.complaint.text) === 'strange' ? fridgeIsWarm(incident.logs) : '',
  ].join('/');
  return look(one) === look(other);
}

/**
 * The right answer, with a reason the model could have found in its prompt.
 * Returns null when the tickets it was shown don't support the right answer, because that would teach guessing.
 */
function solution({ cause, records, complaint }: TestCase, culprits: Culprits, past?: PastTicket[]): Answer | null {
  const { role } = CAUSES[cause];
  const incident: Incident = { complaint, logs: buildCase(records, complaint, 2).logs! };
  const seen = firstLook(incident);
  if (!past) return { reason: `${seen} There are no past tickets to check it against.`, role };

  const used = new Set([...cluesIn(incident).values()].filter((value) => value !== NOT_USED));
  const warnings = findSimilar(incident, past).flatMap((ticket) => {
    const found = [...used].find((name) => /[-A-Z]/.test(name) && ticket.sign.includes(name));
    return found ? [{ found, ticket }] : [];
  });
  const culprit = culpritOf(cause, culprits);
  if (!culprit) {
    return warnings.length === 0 ? { reason: `${seen} No similar past ticket blames anything this order used.`, role } : null;
  }
  const match = warnings.find(({ found, ticket }) => found === culprit && ticket.solvedBy === role);
  if (!match || warnings.some(({ found }) => found !== culprit)) return null;
  return { reason: `${seen} This order used ${culprit}, and a similar past ticket says: "${match.ticket.sign}"`, role };
}

function firstLook({ complaint, logs }: Incident): string {
  const { item, station } = logs.item;
  if (symptomOf(complaint.text) === 'strange' && fridgeIsWarm(logs)) return 'The walk-in fridge was reading warm.';
  if (symptomOf(complaint.text) !== 'cold') return `The ${item} was made by ${station}, and timings don't explain a bad taste.`;
  if (lampIsOff(logs)) return 'The heat lamp was reading cold.';
  const slowest = slowestRole(logs);
  return slowest ? `The longest delay in the logs was at ${slowest}.` : 'Nobody was slow and the heat lamp was working.';
}

export function shuffle<T>(items: T[]): T[] {
  const random = new Random(FIRST_TRAINING_SEED);
  return items.map((item) => ({ item, order: random.next() })).sort((a, b) => a.order - b.order).map(({ item }) => item);
}
