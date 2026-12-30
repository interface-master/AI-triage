import type { KeyboardEvent, ReactNode } from 'react';
import { culpritOf, type CauseId } from '../src/sim/causes';
import type { Minutes, RoleName } from '../src/sim/types';
import { isRight, LEVELS, type Ticket } from './clerk';
import { BREAKS, EQUIPMENT, NAMES, type Place } from './parts';
import type { CourseRun, Show } from './replay';

type Point = [number, number];
interface Box { x: number; y: number; w: number; h: number }

const STATIONS = ['grill', 'saute', 'fry', 'cold-station', 'pastry', 'bartender'] as const;
const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const BOXES = {
  host: box(14, 40, 108, 60), guests: box(14, 250, 108, 100), busser: box(14, 470, 108, 60),
  waiter: box(186, 250, 134, 100), 'order-system': box(530, 24, 366, 84), expediter: box(460, 440, 500, 96),
  purchasing: box(1130, 150, 156, 92), 'prep-cook': box(1130, 266, 156, 80), maintenance: box(1130, 370, 156, 70), dishwasher: box(1130, 464, 156, 106),
  clerk: box(400, 628, 480, 80),
  ...Object.fromEntries(STATIONS.map((name, i) => [name, box(352 + i * 122, 260, 112, 104)])) as Record<(typeof STATIONS)[number], Box>,
} satisfies Record<Place, Box>;
const middle = ({ x, w }: Box): number => x + w / 2;
const passAt = (station: string): number => Math.min(930, Math.max(490, middle(BOXES[station as RoleName])));

/** The routes things travel. Orders and plates move along the same lines that are drawn. */
const ORDERING: Point[] = [[253, 250], [253, 66], [530, 66]];
const COLLECTING: Point[] = [[460, 488], [253, 488], [253, 350]];
const SERVING: Point[] = [[186, 300], [122, 300]];
const COMPLAINING: Point[] = [[122, 330], [154, 330], [154, 666], [400, 666]];
const toStation = (station: string): Point[] => [[713, 108], [middle(BOXES[station as RoleName]), 260]];
const toPass = (station: string): Point[] => [[middle(BOXES[station as RoleName]), 364], [passAt(station), 440]];
const filingTo = (role: RoleName, level: number): Point[] => {
  const { y, h } = BOXES[role];
  return [[540 + level * 50, 628], [middle(BOXES[role]) + (level - 2) * 26, y + h]];
};

const LINES: { points: Point[]; says?: string; at?: Point }[] = [
  { points: ORDERING, says: 'orders', at: [300, 58] },
  ...STATIONS.map((name) => ({ points: toStation(name) })),
  ...STATIONS.map((name) => ({ points: toPass(name) })),
  { points: COLLECTING, says: 'plates', at: [300, 480] },
  { points: SERVING },
  { points: [[68, 100], [68, 250]], says: 'seats', at: [76, 180] },
  { points: [[68, 350], [68, 470]], says: 'used plates', at: [76, 415] },
  { points: [[68, 530], [68, 592], [1208, 592], [1208, 570]] },
  { points: [[1130, 196], [1108, 196], [1108, 262], [1088, 262]] },
  { points: [[1130, 306], [1088, 306]] },
  { points: [[1130, 405], [1088, 405]] },
  { points: [[1130, 517], [1088, 517]] },
  { points: COMPLAINING, says: 'complaints', at: [164, 658] },
];

/** How long things take to move between components, in minutes of the evening. */
const TRAVEL = 1;
export const FLIGHT = 1.5;
const TOKEN = { w: 32, h: 19 };

function along(points: Point[], share: number): Point {
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i]![0], y - points[i]![1]));
  let left = Math.min(1, Math.max(0, share)) * lengths.reduce((a, b) => a + b, 0);
  for (const [i, length] of lengths.entries()) {
    if (left <= length) {
      const [from, to] = [points[i]!, points[i + 1]!];
      const part = length === 0 ? 0 : left / length;
      return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
    }
    left -= length;
  }
  return points.at(-1)!;
}

interface Token { id: string; run: CourseRun; at: Point; bad: boolean }

/** Where every order is at this minute. Things standing still queue up in rows inside their component. */
function placeTokens(runs: CourseRun[], now: Minutes): { tokens: Token[]; more: Map<Place, number> } {
  const tokens: Token[] = [];
  const more = new Map<Place, number>();
  const standing = new Map<Place, number>();
  const stand = (place: 'expediter' | (typeof STATIONS)[number], id: string, run: CourseRun, bad: boolean): void => {
    const { x, y, w } = BOXES[place];
    const n = standing.get(place) ?? 0;
    standing.set(place, n + 1);
    const perRow = Math.floor((w - 8) / (TOKEN.w + 3));
    if (n >= perRow * 2) return void more.set(place, (more.get(place) ?? 0) + 1);
    const top = place === 'expediter' ? y + 50 : y + 66;
    tokens.push({ id, run, bad, at: [x + 6 + TOKEN.w / 2 + (n % perRow) * (TOKEN.w + 3), top + Math.floor(n / perRow) * (TOKEN.h + 3)] });
  };
  const move = (id: string, run: CourseRun, points: Point[], share: number, bad: boolean): void => {
    tokens.push({ id, run, at: along(points, share), bad });
  };

  const entering = new Set<number>();
  for (const run of runs) {
    if (now < run.enteredAt - TRAVEL || now > run.deliveredAt + 0.4) continue;
    const bad = (run.troubles[0]?.from ?? Infinity) <= now;
    if (now < run.enteredAt) {
      if (!entering.has(run.orderId)) move(`in-${run.orderId}`, run, ORDERING, now - run.enteredAt + 1, false);
      entering.add(run.orderId);
      continue;
    }
    if (now >= run.pickedUpAt) {
      const share = (now - run.pickedUpAt) / (run.deliveredAt - run.pickedUpAt);
      move(run.key, run, [...COLLECTING, ...SERVING], share, bad);
      continue;
    }
    let onPass = false;
    for (const part of run.parts) {
      const { componentId, station } = part.ticket;
      const id = `part-${componentId}`;
      const partBad = part.trouble !== null && part.trouble.from <= now;
      const arrives = Math.max(run.enteredAt + 0.3, Math.min(run.enteredAt + TRAVEL, part.startedAt));
      if (now < arrives) move(id, run, toStation(station), (now - run.enteredAt) / (arrives - run.enteredAt), false);
      else if (now >= part.startedAt && now < part.finishedAt) stand(station as 'grill', id, run, partBad);
      else if (now >= part.finishedAt && now < part.finishedAt + 0.6) move(id, run, toPass(station), (now - part.finishedAt) / 0.6, partBad);
      else if (now >= part.finishedAt) onPass = true;
    }
    if (onPass) stand('expediter', run.key, run, bad);
  }
  return { tokens, more };
}

interface Props {
  show: Show; now: Minutes; broken: CauseId | undefined; tickets: Ticket[];
  selected: Ticket | undefined; following: string | undefined; place: Place | undefined;
  onPlace: (place: Place) => void; onFollow: (run: CourseRun) => void; onTicket: (ticket: Ticket) => void;
}

export function KitchenMap({ show, now, broken, tickets, selected, following, place, onPlace, onFollow, onTicket }: Props) {
  const { tokens, more } = placeTokens(show.runs, now);
  const filed = tickets.filter((t) => t.filedAt + FLIGHT <= now);
  const flying = tickets.filter((t) => t.filedAt <= now && t.filedAt + FLIGHT > now);
  const complaining = tickets.filter((t) => t.complaint.at <= now && t.filedAt > now);
  const lamp = show.evening.records.readings.filter((r) => r.equipment === 'heat lamp' && r.at <= now).at(-1);
  const culprit = broken && (broken === 'heat-lamp-fails' ? 'heat-lamp' : culpritOf(broken));

  return (
    <div className="scroll map">
      <svg viewBox="0 0 1300 730" role="group" aria-label="Map of the restaurant. Orders move from the waiter to the stations, the pass and the guests.">
        <defs>
          <marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8Z" className="tip" /></marker>
        </defs>
        <rect className="kitchen" x="338" y="236" width="750" height="316" rx="6" />
        {LINES.map(({ points, says, at }, i) => (
          <g key={i}>
            <polyline className="line" points={points.join(' ')} markerEnd="url(#tip)" />
            {says && at && <text className="says" x={at[0]} y={at[1]}>{says}</text>}
          </g>
        ))}

        {(Object.keys(BOXES) as Place[]).map((name) => (
          <Component key={name} name={name} broken={broken !== undefined && BREAKS[broken].at === name} chosen={place === name} onPlace={onPlace}>
            {(EQUIPMENT[name] ?? []).map(({ id, short }, i) => {
              const spot = equipmentSpot(name, i);
              return (
                <g key={id} className={id === culprit ? 'kit bad' : 'kit'}>
                  <title>{id}</title>
                  <rect x={spot.x} y={spot.y} width={spot.w} height="19" rx="3" />
                  <text x={spot.x + spot.w / 2} y={spot.y + 14}>{id === 'heat-lamp' ? `Heat lamp ${lamp?.celsius.toFixed(0) ?? 60}°C` : short}</text>
                </g>
              );
            })}
            {more.has(name) && <text className="more" x={BOXES[name].x + BOXES[name].w - 6} y={BOXES[name].y + 18}>+{more.get(name)}</text>}
          </Component>
        ))}

        {selected && selected.filedAt <= now && selected.filings.map(({ level, answer }) => (
          <polyline key={level} className={`filing ${tone(isRight(selected, answer.role))}`} points={filingTo(answer.role, level).join(' ')} />
        ))}

        {tokens.map(({ id, run, at: [x, y], bad }) => (
          <g key={id} className={`token${bad ? ' bad' : ''}${run.key === following ? ' followed' : ''}`} transform={`translate(${x} ${y})`} onClick={() => onFollow(run)}>
            <title>{`Table ${run.table}, ${run.course}`}</title>
            <rect x={-TOKEN.w / 2} y={-TOKEN.h / 2} width={TOKEN.w} height={TOKEN.h} rx="3" />
            <text y="4.5">T{run.table}</text>
          </g>
        ))}

        {complaining.map((ticket, i) => {
          const share = (now - ticket.complaint.at) / 1.5;
          const [x, y] = share < 1 ? along(COMPLAINING, share) : [420 + (i % 12) * 36, 688];
          return (
            <g key={ticket.complaint.id} className="slip" transform={`translate(${x} ${y})`} onClick={() => onTicket(ticket)}>
              <title>{ticket.complaint.text}</title>
              <rect x="-17" y="-11" width="34" height="22" /><text y="4.5">T{ticket.complaint.table}!</text>
            </g>
          );
        })}

        {(Object.keys(BOXES) as Place[]).map((name) => <Inbox key={name} name={name} filed={filed} />)}

        {[...flying.map((ticket) => ({ ticket, share: (now - ticket.filedAt) / FLIGHT })), ...(selected && filed.includes(selected) ? [{ ticket: selected, share: 1 }] : [])]
          .flatMap(({ ticket, share }) => ticket.filings.map(({ level, answer }) => {
            const [x, y] = along(filingTo(answer.role, level), share);
            return (
              <g key={`${ticket.complaint.id}-${level}`} className={`agent ${tone(isRight(ticket, answer.role))}`} transform={`translate(${x} ${y})`} onClick={() => onTicket(ticket)}>
                <title>{`Agent ${level} filed table ${ticket.complaint.table}'s complaint to ${NAMES[answer.role]}`}</title>
                <circle r="12" /><text y="5">{level}</text>
              </g>
            );
          }))}
      </svg>
    </div>
  );
}

export const tone = (right: boolean | null): string => (right === null ? 'neither' : right ? 'right' : 'wrong');

function equipmentSpot(place: Place, i: number): { x: number; y: number; w: number } {
  const { x, y, w } = BOXES[place];
  switch (place) {
    case 'order-system': return { x: x + 10 + i * 87, y: y + 48, w: 82 };
    case 'waiter': return { x: x + 6 + i * 25, y: y + 36, w: 23 };
    case 'expediter': return { x: x + w - 128, y: y + 8, w: 120 };
    case 'purchasing': return { x: x + 8 + (i % 2) * 72, y: y + 32 + Math.floor(i / 2) * 25, w: 68 };
    case 'dishwasher': return i < 2 ? { x: x + 8 + i * 72, y: y + 32, w: 68 } : { x: x + 8 + (i - 2) * 36, y: y + 57, w: 32 };
    case 'prep-cook': return { x: x + 8 + i * 48, y: y + 34, w: 44 };
    default: return { x: x + 6 + i * 26, y: y + 30, w: 23 };
  }
}

function Component({ name, broken, chosen, onPlace, children }: { name: Place; broken: boolean; chosen: boolean; onPlace: (place: Place) => void; children: ReactNode }) {
  const { x, y, w, h } = BOXES[name];
  const breakable = Object.values(BREAKS).some(({ at }) => at === name);
  const press = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onPlace(name);
  };
  const says = { expediter: 'Expediter, at the pass', clerk: 'Clerk: three agents read every complaint' }[name as string] ?? NAMES[name];
  return (
    <g
      className={`place ${name}${broken ? ' broken' : ''}${chosen ? ' chosen' : ''}${breakable ? ' breakable' : ''}`}
      {...(breakable && { role: 'button', tabIndex: 0, onClick: () => onPlace(name), onKeyDown: press, 'aria-label': `${NAMES[name]}. Choose how to break it.` })}
    >
      <rect x={x} y={y} width={w} height={h} rx="5" />
      <text className="name" x={x + 9} y={y + 21}>{says}</text>
      {children}
    </g>
  );
}

/** How many tickets each agent has filed to this role so far, split into right and wrong. */
function Inbox({ name, filed }: { name: Place; filed: Ticket[] }) {
  const piles = LEVELS.flatMap((level) => (['right', 'wrong', 'neither'] as const).flatMap((kind) => {
    const n = filed.filter((t) => t.filings.some((f) => f.level === level && f.answer.role === name && tone(isRight(t, f.answer.role)) === kind)).length;
    return n > 0 ? [{ level, kind, n }] : [];
  }));
  const { x, y } = BOXES[name];
  return piles.map(({ level, kind, n }, i) => (
    <g key={`${level}-${kind}`} className={`pile ${kind}`} transform={`translate(${x + 4 + i * 38} ${y - 11})`}>
      <title>{`Agent ${level}: ${n} filed here, ${kind === 'neither' ? 'nothing was broken' : kind}`}</title>
      <rect width="35" height="18" rx="9" /><text x="17.5" y="13.5">{level}: {n}</text>
    </g>
  ));
}
