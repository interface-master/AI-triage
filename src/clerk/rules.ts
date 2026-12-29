import type { RoleName } from '../sim/types';
import { cluesIn, lampIsOff, NOT_USED, slowestRole, symptomOf } from './clues';
import type { CaseView, Incident, PastTicket } from './views';

/** Tonight's complaints this close together probably share a cause. */
const RELATED_MINUTES = 90;
/** Ignore a look this rare for a lesson. It is probably a ticket that was closed wrongly. */
const RARE_LOOK = 0.1;

/**
 * Hand-written stand-ins for the three agents. They show how much each extra
 * layer of context is worth before any AI is involved, and give it a score to beat.
 */
export function decideByRules(view: CaseView): RoleName {
  if (!view.logs) return view.item.madeBy;
  const incident = { complaint: view.complaint, logs: view.logs };
  if (!view.tickets) return decideFromLogs(incident);

  const related = view.tickets.tonight.filter((other) => Math.abs(other.complaint.at - view.complaint.at) <= RELATED_MINUTES);
  return decideFromTickets(incident, related, view.tickets.past);
}

/** Agent 2: blame whoever added the longest wait, then failing equipment, then whoever made it. */
export function decideFromLogs({ complaint, logs }: Incident): RoleName {
  if (symptomOf(complaint.text) !== 'cold') return logs.item.station;
  return slowestRole(logs) ?? (lampIsOff(logs) ? 'maintenance' : logs.item.station);
}

/** Something a past ticket taught us: when a case looks like this, check that log for that value. */
interface Lesson {
  solvedBy: RoleName;
  /** What these cases looked like at first glance, with a count for each look. */
  looks: Map<string, number>;
  tickets: number;
  check: string;
  value: string;
}

/**
 * Agent 3: start from what the logs suggest, then read past tickets for look-alikes.
 * Closing notes name the log entry that settled them, so check that entry tonight.
 */
function decideFromTickets(incident: Incident, related: Incident[], past: PastTicket[]): RoleName {
  const { lessons, usual } = study(past);
  const alike = [incident, ...related.filter((other) => symptomOf(other.complaint.text) === symptomOf(incident.complaint.text))];
  const clues = alike.map(cluesIn);
  const looks = alike.map(firstGlance);

  let best: { solvedBy: RoleName; evidence: number } | undefined;
  for (const lesson of lessons) {
    // Go by most of tonight's complaints, because any one of them may have records missing.
    const familiar = looks.filter((look) => (lesson.looks.get(look) ?? 0) / lesson.tickets >= RARE_LOOK);
    if (familiar.length < alike.length / 2) continue;
    // How much more often does tonight show this sign than an ordinary night would?
    const byChance = usual(lesson);
    let evidence = 0;
    for (const found of clues) {
      const value = found.get(lesson.check);
      if (value !== undefined) evidence += value === lesson.value ? Math.log(0.97 / byChance) : Math.log(0.03 / (1 - byChance));
    }
    if (evidence > 0 && evidence > (best?.evidence ?? 0)) best = { solvedBy: lesson.solvedBy, evidence };
  }
  return best?.solvedBy ?? mostCommon(alike.map(decideFromLogs));
}

function firstGlance(incident: Incident): string {
  const clues = cluesIn(incident);
  return [clues.get('symptom'), clues.get('slowest'), clues.get('heat lamp')].join('/');
}

interface Studied { lessons: Lesson[]; usual: (lesson: Lesson) => number }
const studied = new WeakMap<PastTicket[], Studied>();

function study(past: PastTicket[]): Studied {
  const known = studied.get(past);
  if (known) return known;

  const lessons = new Map<string, Lesson>();
  for (const ticket of past) {
    for (const [name, value] of cluesIn(ticket)) {
      // Trust a note only when the ticket's own logs back it up.
      if (!ticket.rejection || !ticket.sign.includes(value) || value === NOT_USED || !/[-A-Z]/.test(value)) continue;
      const key = `${ticket.solvedBy}/${name}/${value}`;
      const lesson = lessons.get(key) ?? { solvedBy: ticket.solvedBy, looks: new Map(), tickets: 0, check: name, value };
      lesson.tickets += 1;
      const look = firstGlance(ticket);
      lesson.looks.set(look, (lesson.looks.get(look) ?? 0) + 1);
      lessons.set(key, lesson);
    }
  }

  const chances = new Map([...lessons.values()].map((lesson) => {
    const others = past.filter((ticket) => ticket.solvedBy !== lesson.solvedBy)
      .map((ticket) => cluesIn(ticket).get(lesson.check))
      .filter((value) => value !== undefined && value !== NOT_USED);
    const matching = others.filter((value) => value === lesson.value).length;
    return [lesson, (matching + 1) / (others.length + 3)];
  }));
  const result: Studied = { lessons: [...lessons.values()], usual: (lesson) => chances.get(lesson) as number };
  studied.set(past, result);
  return result;
}

function mostCommon(roles: RoleName[]): RoleName {
  const counts = new Map<RoleName, number>();
  for (const role of roles) counts.set(role, (counts.get(role) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]![0];
}
