import type { PlateEvent } from '../records/types';
import type { Incident, Logs } from './views';

/** Closer to the due time than this is normal, or could be a wrong clock. */
const ON_TIME_MINUTES = 3;

/**
 * Works out how long each step took, because small models are poor at comparing times.
 * It gives plain measurements. Deciding which one matters, and whose fault it is, stays with the model.
 */
export function describeTimings({ tickets, events }: Logs): string {
  const items = tickets.map((ticket) => {
    const finished = events.find((event) => event.event === 'finished' && event.componentId === ticket.componentId);
    return `- ${ticket.item} (${ticket.station}): ${finished ? againstDue(finished.at - ticket.dueAt) : 'finish time not on record'}`;
  });

  const steps = stepsOf(events);
  return `# Time taken at each step
Worked out from the logs above.

${[
    ...items,
    `- From the last item finishing to the call: ${lengthOf(steps.toCall)}`,
    `- From the call to the pickup: ${lengthOf(steps.toPickup)}`,
    `- From the pickup to the delivery: ${lengthOf(steps.toDelivery)}`,
  ].join('\n')}`;
}

/** One complaint in a few lines, so that an agent can compare many. */
export function describeBriefly({ complaint, logs }: Incident): string {
  const { item, orders, tickets, events, readings } = logs;
  const used = [orders[0]?.terminal, orders[0]?.pager, item.burner, item.tub, item.washer, item.shelf, item.supplier].filter(Boolean);
  const offTime = tickets.flatMap((ticket) => {
    const finished = events.find((event) => event.event === 'finished' && event.componentId === ticket.componentId);
    if (!finished || Math.abs(finished.at - ticket.dueAt) < ON_TIME_MINUTES) return [];
    return [`${ticket.item} (${[ticket.station, ticket.burner].filter(Boolean).join(', ')}) ${againstDue(finished.at - ticket.dueAt)}`];
  });
  const steps = stepsOf(events);
  const lamp = readings.filter((reading) => reading.equipment === 'heat lamp').at(-1);
  return [
    `"${complaint.text}" Made by ${item.station}. Used ${used.join(', ')}.`,
    `Finishing times: ${offTime.join('; ') || 'all on time'}. Wait for the call: ${lengthOf(steps.toCall)}. Wait for the pickup: ${lengthOf(steps.toPickup)}. Heat lamp: ${lamp ? `${lamp.celsius.toFixed(0)}°C` : 'not on record'}.`,
  ].join(' ');
}

interface Steps { toCall?: number; toPickup?: number; toDelivery?: number }

function stepsOf(events: PlateEvent[]): Steps {
  const at = (name: string): number | undefined => events.find((event) => event.event === name)?.at;
  const finishes = events.filter((event) => event.event === 'finished').map((event) => event.at);
  const between = (from: number | undefined, to: number | undefined): number | undefined =>
    from === undefined || to === undefined ? undefined : Math.max(0, to - from);
  return {
    toCall: between(finishes.length > 0 ? Math.max(...finishes) : undefined, at('called')),
    toPickup: between(at('called'), at('picked-up')),
    toDelivery: between(at('picked-up'), at('delivered')),
  };
}

const lengthOf = (length: number | undefined): string => (length === undefined ? 'not on record' : minutes(length));

function againstDue(late: number): string {
  if (Math.round(late) === 0) return 'finished on time';
  return `finished ${minutes(Math.abs(late))} ${late > 0 ? 'after' : 'before'} it was due`;
}

function minutes(length: number): string {
  const whole = Math.round(length);
  return whole === 1 ? '1 minute' : `${whole} minutes`;
}
