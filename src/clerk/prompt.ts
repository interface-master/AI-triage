import { clock } from '../records/clock';
import { ROLES, type Minutes } from '../sim/types';
import { findSimilar, type Search } from './look-up';
import { NORMAL_GUIDE } from './normal-guide';
import { ROLE_GUIDE } from './role-guide';
import { describeCounts } from './ticket-counts';
import { describeBriefly, describeTimings } from './timings';
import type { CaseView, Incident, Logs, PastTicket } from './views';

export interface PromptOptions {
  /** Also describe what a good evening looks like. */
  guide?: boolean;
  /** Also work out how long each step took. Only agents that see the logs get this. */
  timings?: boolean;
  /** Also count how every similar past ticket was solved. Only agent 3 gets this. */
  counts?: boolean;
  /** How to pick the past tickets. Only agent 3 gets these. */
  search?: Search;
  /** Notes from checking each possible cause one at a time. */
  checks?: string;
}

/** Older complaints tonight are less likely to share a cause. */
const RECENT_MINUTES = 90;
const MOST_RECENT = 8;

/** Writes out everything an agent may see. All agents get the same instructions, so only the context differs. */
export function writePrompt(view: CaseView, { guide = false, timings = false, counts = false, search, checks }: PromptOptions = {}): string {
  const { complaint, item, logs, tickets } = view;
  return [
    'You handle complaints at a restaurant. Decide which one role should get the ticket: the role that caused the problem and can fix it.',
    `# Roles\n${ROLES.map((role) => `- ${role}: ${ROLE_GUIDE[role]}`).join('\n')}`,
    ...(guide ? [NORMAL_GUIDE] : []),
    `# Complaint\n${time(complaint.at)}, table ${complaint.table}, seat ${complaint.seat}: "${complaint.text}"\nThe ${item.name} was made by: ${item.madeBy}`,
    ...(logs ? [describeLogs(logs)] : []),
    ...(logs && timings ? [describeTimings(logs)] : []),
    ...(logs && tickets ? [describeTonight(tickets.tonight, complaint.at), describePast(findSimilar({ complaint, logs }, tickets.past, search))] : []),
    ...(logs && tickets && counts ? [describeCounts({ complaint, logs }, tickets.past)] : []),
    ...(checks ? [checks] : []),
    'Give your reason in one or two sentences, then the role.',
  ].join('\n\n');
}

/** The other complaints tonight that an agent gets to read. */
export const recentTonight = (tonight: Incident[], now: Minutes): Incident[] =>
  tonight.filter((other) => now - other.complaint.at <= RECENT_MINUTES).slice(-MOST_RECENT);

export function describeTonight(tonight: Incident[], now: Minutes): string {
  return `# Other complaints tonight
Not solved yet. They may or may not have the same cause.

${list(recentTonight(tonight, now).map((other) => `- ${time(other.complaint.at)} ${describeBriefly(other)}`))}`;
}

function describePast(past: PastTicket[]): string {
  const tickets = past.map((ticket, i) => `Past ticket ${i + 1}
- Complaint: ${describeBriefly(ticket)}
- First filed to: ${ticket.firstFiledTo}. ${ticket.rejection ? `Their reply: "${ticket.rejection}"` : 'They accepted it.'}
- Solved by: ${ticket.solvedBy}. ${ticket.resolution}
- What gave it away: ${ticket.sign}`);
  return `# Similar tickets from past evenings
These looked the most like this complaint, but they can have different causes. A past answer applies only if what gave it away is also true tonight. A few were closed with the wrong answer.

${tickets.join('\n\n') || 'None'}`;
}

function describeLogs({ item, orders, tickets, events, readings }: Logs): string {
  const names = new Map(tickets.map((ticket) => [ticket.componentId, ticket.item]));
  const order = orders[0];
  const made = tickets.map((ticket) => {
    const used = (['burner', 'supplier', 'lot', 'tub', 'prepBatch', 'washer', 'shelf', 'rack'] as const)
      .flatMap((name) => (ticket[name] ? [`${name === 'prepBatch' ? 'prep batch' : name} ${ticket[name]}`] : []));
    const note = ticket.note ? `, note "${ticket.note}"` : '';
    const mark = ticket.componentId === item.componentId ? ' (the item in the complaint)' : '';
    return `- ${ticket.item}${mark}: ${ticket.station}, due ${time(ticket.dueAt)}${note}. Used ${used.join(', ') || 'nothing on record'}`;
  });
  const timeline = [...events].sort((a, b) => a.at - b.at).map((event) => {
    const what = event.componentId === null ? `the ${event.course} course` : names.get(event.componentId) ?? 'an item';
    return `- ${time(event.at)} ${event.role} ${event.event} ${what}`;
  });
  const equipment = readings.map((reading) => `- ${time(reading.at)} ${reading.equipment}: ${reading.celsius.toFixed(0)}°C`);

  return `# Logs for that course
Some records may be missing, and a role's clock can be wrong by up to 2 minutes.

Order: entered ${order ? time(order.enteredAt) : 'at an unknown time'} on ${order?.terminal}, table holding ${order?.pager}

Items:
${list(made)}

Timeline:
${list(timeline)}

Equipment readings in the last 30 minutes:
${list(equipment)}`;
}

const list = (lines: string[]): string => lines.join('\n') || '- none on record';
const time = (minutes: Minutes): string => clock(minutes).slice(11, 16);
