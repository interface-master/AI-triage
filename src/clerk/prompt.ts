import { clock } from '../records/store';
import { ROLES, type Minutes } from '../sim/types';
import { NORMAL_GUIDE } from './normal-guide';
import { ROLE_GUIDE } from './role-guide';
import { describeTimings } from './timings';
import type { CaseView, Logs } from './views';

export interface PromptOptions {
  /** Also describe what a good evening looks like. */
  guide?: boolean;
  /** Also work out how long each step took. Only agents that see the logs get this. */
  timings?: boolean;
}

/** Writes out everything an agent may see. All agents get the same instructions, so only the context differs. */
export function writePrompt(view: CaseView, { guide = false, timings = false }: PromptOptions = {}): string {
  if (view.tickets) throw new Error('The AI version of agent 3 is not built yet');
  const { complaint, item, logs } = view;
  return [
    'You handle complaints at a restaurant. Decide which one role should get the ticket: the role that caused the problem and can fix it.',
    `# Roles\n${ROLES.map((role) => `- ${role}: ${ROLE_GUIDE[role]}`).join('\n')}`,
    ...(guide ? [NORMAL_GUIDE] : []),
    `# Complaint\n${time(complaint.at)}, table ${complaint.table}, seat ${complaint.seat}: "${complaint.text}"\nThe ${item.name} was made by: ${item.madeBy}`,
    ...(logs ? [describeLogs(logs)] : []),
    ...(logs && timings ? [describeTimings(logs)] : []),
    'Give your reason in one or two sentences, then the role.',
  ].join('\n\n');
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
