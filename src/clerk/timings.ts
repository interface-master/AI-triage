import type { Logs } from './views';

/**
 * Works out how long each step took, because small models are poor at comparing times.
 * It gives plain measurements. Deciding which one matters, and whose fault it is, stays with the model.
 */
export function describeTimings({ tickets, events }: Logs): string {
  const items = tickets.map((ticket) => {
    const finished = events.find((event) => event.event === 'finished' && event.componentId === ticket.componentId);
    return `- ${ticket.item} (${ticket.station}): ${finished ? againstDue(finished.at - ticket.dueAt) : 'finish time not on record'}`;
  });

  const at = (name: string): number | undefined => events.find((event) => event.event === name)?.at;
  const finishes = events.filter((event) => event.event === 'finished').map((event) => event.at);
  const lastFinish = finishes.length > 0 ? Math.max(...finishes) : undefined;
  const step = (label: string, from: number | undefined, to: number | undefined): string =>
    `- ${label}: ${from === undefined || to === undefined ? 'not on record' : minutes(Math.max(0, to - from))}`;

  return `# Time taken at each step
Worked out from the logs above.

${[
    ...items,
    step('From the last item finishing to the call', lastFinish, at('called')),
    step('From the call to the pickup', at('called'), at('picked-up')),
    step('From the pickup to the delivery', at('picked-up'), at('delivered')),
  ].join('\n')}`;
}

function againstDue(late: number): string {
  if (Math.round(late) === 0) return 'finished on time';
  return `finished ${minutes(Math.abs(late))} ${late > 0 ? 'after' : 'before'} it was due`;
}

function minutes(length: number): string {
  const whole = Math.round(length);
  return whole === 1 ? '1 minute' : `${whole} minutes`;
}
