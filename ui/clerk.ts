import type { Answer } from '../src/clerk/agent';
import { cluesIn, symptomOf } from '../src/clerk/clues';
import { buildHistory } from '../src/clerk/history';
import { writePrompt } from '../src/clerk/prompt';
import { answerByRules } from '../src/clerk/rules';
import { buildCase, type AgentLevel, type CaseView, type PastTicket } from '../src/clerk/views';
import type { Complaint } from '../src/records/types';
import type { Minutes, RoleName } from '../src/sim/types';
import { complaintCause, ownerOf, runOf, time, type CourseRun, type Show } from './replay';
import type { CauseId } from '../src/sim/causes';

export const LEVELS: AgentLevel[] = [1, 2, 3];
/** How long the clerk holds a complaint before filing it. All three agents get the same time. */
export const CLERK_TAKES = 5;
/** The settings that did best in the experiments with a local model. */
const PROMPT = { guide: true, timings: true };

export interface Filing { level: AgentLevel; view: CaseView; answer: Answer }
export interface Ticket {
  complaint: Complaint;
  run: CourseRun | undefined;
  filedAt: Minutes;
  /** What was really broken. For the person watching only: the agents are never given it. */
  cause: CauseId | null;
  filings: Filing[];
}

let history: PastTicket[] | undefined;
/** 200 past evenings of solved tickets, the same ones the experiments use. */
export const pastTickets = (): PastTicket[] => (history ??= buildHistory(200));

/** Every complaint of the evening, with what each agent does about it. Agents see only what was known when they filed. */
export function fileTickets(show: Show): Ticket[] {
  return show.messy.complaints.map((complaint) => {
    const filedAt = complaint.at + CLERK_TAKES;
    const filings = LEVELS.map((level) => {
      const view = buildCase(show.messy, complaint, level, pastTickets(), filedAt);
      return { level, view, answer: answerByRules(view) };
    });
    return { complaint, filedAt, filings, cause: complaintCause(show, complaint), run: runOf(show, complaint, show.messy) };
  }).sort((a, b) => a.filedAt - b.filedAt);
}

/** Null when nothing was broken, because then no role is the right answer. */
export const isRight = ({ cause }: Ticket, role: RoleName): boolean | null => (cause === null ? null : ownerOf(cause) === role);

export const promptFor = ({ view }: Filing): string => writePrompt(view, PROMPT);
export const PROMPT_SETTINGS = PROMPT;

/** The facts an agent has that the one before it didn't, in a few short lines. */
export function newFacts({ view, level }: Filing): string[] {
  const { complaint, item, logs, tickets } = view;
  if (level === 1 || !logs) return [`The complaint: "${complaint.text}"`, `Who made the ${item.name}: ${item.madeBy}`];
  const clues = cluesIn({ complaint, logs });
  if (level === 2 || !tickets) {
    const used = ['terminal', 'pager', 'last burner', 'supplier', 'tub', 'washer', 'shelf'].map((name) => clues.get(name)).filter((v) => v && v !== 'not used');
    const slowest = clues.get('slowest');
    return [
      `The order's timeline, ${logs.events.length} log lines`,
      ...(slowest ? [`Longest delay: ${slowest}`] : []),
      `Heat lamp: ${clues.get('heat lamp') === 'on' ? 'working' : 'off'}`,
      `Used: ${[...new Set(used)].join(', ')}`,
    ];
  }
  const symptom = symptomOf(complaint.text);
  const alike = tickets.tonight.filter((other) => symptomOf(other.complaint.text) === symptom).length;
  const about = { cold: 'cold food', salty: 'salty food', strange: 'a strange taste' }[symptom];
  return [
    tickets.tonight.length === 0 ? 'No other complaints yet tonight' : `Tonight's other complaints: ${tickets.tonight.length}, with ${alike} about ${about}`,
    `Solved tickets from past evenings: ${tickets.past.length.toLocaleString('en')}`,
  ];
}

export { time };
