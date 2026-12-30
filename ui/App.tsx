import { useEffect, useMemo, useRef, useState } from 'react';
import type { CauseId, Failure } from '../src/sim/causes';
import { lastsAllEvening } from '../src/sim/causes';
import { fileTickets, isRight, LEVELS, type Ticket } from './clerk';
import { FLIGHT, KitchenMap, tone } from './KitchenMap';
import { OrderPath } from './OrderPath';
import { BREAKS, CLEAR, MISLEADING, NAMES, type Place } from './parts';
import { breakNow, brokenAt, repairNow, stage, time } from './replay';
import { TicketStory } from './TicketStory';

/** Minutes of the evening for each second you watch. */
const SPEEDS = [{ name: 'Slow', rate: 0.7 }, { name: 'Normal', rate: 2 }, { name: 'Fast', rate: 8 }];
/** The page opens with the evening already under way. */
const OPENS_AT = 22;
const FIRST_SEED = 2;

type Chosen = { ticket: number } | { course: string } | null;

export function App() {
  const [seed, setSeed] = useState(FIRST_SEED);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [now, setNow] = useState(OPENS_AT);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [rate, setRate] = useState(2);
  const [chosen, setChosen] = useState<Chosen>(null);
  const [place, setPlace] = useState<Place>();

  const show = useMemo(() => stage(seed, failures), [seed, failures]);
  const tickets = useMemo(() => fileTickets(show), [show]);
  usePlayback(playing, rate, show.endsAt, setNow, setPlaying);

  const broken = brokenAt(failures, now);
  const waiting = tickets.filter((t) => t.complaint.at <= now && t.filedAt > now);
  const filed = tickets.filter((t) => t.filedAt <= now);
  const next = tickets.find((t) => t.filedAt > now);
  const affected = show.runs.filter((run) => run.troubles.some((t) => t.from <= now)).length;
  const ticket = chosen && 'ticket' in chosen ? [...filed, ...waiting].find((t) => t.complaint.id === chosen.ticket) : undefined;
  const course = chosen && 'course' in chosen ? show.runs.find((run) => run.key === chosen.course) : undefined;

  // Open the first ticket by itself, then leave the choice alone so it never changes while being read.
  const firstFiled = filed.at(-1)?.complaint.id;
  useEffect(() => {
    if (chosen === null && firstFiled !== undefined) setChosen({ ticket: firstFiled });
  }, [chosen, firstFiled]);

  const startEvening = (newSeed: number): void => {
    setSeed(newSeed);
    setFailures([]);
    setNow(OPENS_AT);
    setChosen(null);
    setPlaying(true);
  };
  const breakIt = (cause: CauseId): void => {
    // Deliveries arrive before opening, so breaking one means starting the evening again.
    const at = lastsAllEvening(cause) || now >= show.endsAt ? 0 : now;
    setFailures(at === 0 ? breakNow([], cause, OPENS_AT) : breakNow(failures.filter((f) => f.startsAt < at), cause, at));
    if (at === 0) setNow(OPENS_AT);
    setChosen(null);
    setPlaying(true);
  };
  const skipToNext = (): void => {
    if (!next) return;
    setNow(next.filedAt + FLIGHT);
    setChosen({ ticket: next.complaint.id });
    setPlaying(false);
  };

  return (
    <>
      <header className="top">
        <h1>Break the restaurant</h1>
        <p className="now" aria-label="Time in the restaurant">{time(now)}</p>
        <div className="controls">
          <button className="main" onClick={() => (now >= show.endsAt ? startEvening(seed + 1) : setPlaying(!playing))}>
            {now >= show.endsAt ? 'New evening' : playing ? 'Pause' : 'Play'}
          </button>
          <div className="speeds" role="group" aria-label="Speed">
            {SPEEDS.map((s) => <button key={s.name} aria-pressed={rate === s.rate} onClick={() => setRate(s.rate)}>{s.name}</button>)}
          </div>
          <button onClick={skipToNext} disabled={!next}>Skip to next ticket</button>
          <button onClick={() => startEvening(seed + 1)}>New evening</button>
        </div>
        <Scrubber now={now} endsAt={show.endsAt} failures={failures} tickets={tickets} onMove={(at) => { setNow(at); setPlaying(false); }} />
      </header>

      <main>
        <div className="stage">
          <KitchenMap
            show={show} now={now} broken={broken?.cause} tickets={tickets} selected={ticket} following={ticket?.run?.key ?? course?.key} place={place}
            onPlace={(p) => setPlace(p === place ? undefined : p)} onFollow={(run) => setChosen({ course: run.key })} onTicket={(t) => setChosen({ ticket: t.complaint.id })}
          />
          <p className="status" aria-live="polite">
            {broken
              ? <><b className="wrong-text">{BREAKS[broken.cause].label}.</b> {affected} {affected === 1 ? 'course' : 'courses'} affected, {waiting.length + filed.length} {waiting.length + filed.length === 1 ? 'complaint' : 'complaints'}, {filed.length} filed. {filed.length === 0 && 'Trouble takes a while to reach the tables.'}</>
              : <>Everything is working. Break something to see what the clerk makes of it, or click any order to follow it.</>}
          </p>
        </div>

        <aside>
          <BreakList broken={broken?.cause} place={place} onBreak={breakIt} onRepair={() => setFailures(repairNow(failures, now))} onAll={() => setPlace(undefined)} />
          <TicketList waiting={waiting} filed={filed} chosen={ticket} onChoose={(t) => setChosen({ ticket: t.complaint.id })} />
        </aside>

        {ticket && ticket.filedAt <= now && <TicketStory key={ticket.complaint.id} ticket={ticket} />}
        {ticket && ticket.filedAt > now && (
          <section className="story"><header><h2>“{ticket.complaint.text}”</h2><p>The clerk files this at {time(ticket.filedAt)}</p></header>{ticket.run && <OrderPath run={ticket.run} />}</section>
        )}
        {course && now < course.deliveredAt && (
          <section className="story"><header><h2>Table {course.table}, {course.course}</h2><p>{course.troubles.some((t) => t.from <= now) ? 'Something has gone wrong' : 'On its way'}</p></header><p className="hint">You’ll see its full path once it is served, at {time(course.deliveredAt)}.</p></section>
        )}
        {course && now >= course.deliveredAt && (
          <section className="story"><header><h2>Table {course.table}, {course.course}</h2><p>Served at {time(course.deliveredAt)}</p></header><OrderPath run={course} /></section>
        )}
      </main>
    </>
  );
}

function usePlayback(playing: boolean, rate: number, endsAt: number, setNow: (change: (was: number) => number) => void, setPlaying: (on: boolean) => void): void {
  const end = useRef(endsAt);
  end.current = endsAt;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(at) {
      // After a hidden tab wakes up, carry on from where it was.
      const passed = Math.min(0.1, Math.max(0, at - last) / 1000);
      last = at;
      setNow((was) => {
        if (was >= end.current) setPlaying(false);
        return Math.min(end.current, was + passed * rate);
      });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, rate, setNow, setPlaying]);
}

function Scrubber({ now, endsAt, failures, tickets, onMove }: { now: number; endsAt: number; failures: Failure[]; tickets: Ticket[]; onMove: (at: number) => void }) {
  const share = (at: number): string => `${(Math.min(at, endsAt) / endsAt) * 100}%`;
  return (
    <div className="scrubber">
      {failures.map((f) => <i key={f.startsAt} className="outage" style={{ left: share(f.startsAt), right: `calc(100% - ${share(Math.min(f.endsAt, now))})` }} />)}
      {tickets.filter((t) => t.filedAt <= now).map((t) => <i key={t.complaint.id} className="mark" style={{ left: share(t.filedAt) }} />)}
      <input id="time" type="range" min="0" max={endsAt} step="0.1" value={now} aria-label="Move through the evening" aria-valuetext={time(now)} onChange={(event) => onMove(Number(event.target.value))} />
    </div>
  );
}

function BreakList({ broken, place, onBreak, onRepair, onAll }: { broken: CauseId | undefined; place: Place | undefined; onBreak: (cause: CauseId) => void; onRepair: () => void; onAll: () => void }) {
  const here = (cause: CauseId): boolean => place === undefined || BREAKS[cause].at === place;
  const groups = [
    { title: 'The logs will point at the right role', causes: CLEAR.filter(here) },
    { title: 'The logs will point at the wrong role', causes: MISLEADING.filter(here) },
  ].filter(({ causes }) => causes.length > 0);
  return (
    <section className="breaks">
      <h2>{place ? `Break the ${NAMES[place].toLowerCase()}` : 'Break something'} {place && <button className="link" onClick={onAll}>Show everything</button>}</h2>
      {broken && <button className="repair" onClick={onRepair}>Repair it: {BREAKS[broken].label.toLowerCase()}</button>}
      {groups.map(({ title, causes }) => (
        <div key={title}>
          <h3>{title}</h3>
          {causes.map((cause) => <button key={cause} aria-pressed={broken === cause} disabled={broken === cause} onClick={() => onBreak(cause)}>{BREAKS[cause].label}</button>)}
        </div>
      ))}
    </section>
  );
}

function TicketList({ waiting, filed, chosen, onChoose }: { waiting: Ticket[]; filed: Ticket[]; chosen: Ticket | undefined; onChoose: (ticket: Ticket) => void }) {
  const scored = filed.filter((t) => t.cause !== null);
  return (
    <section className="tickets">
      <h2>Tickets</h2>
      {scored.length > 0 && (
        <div className="scores">
          {LEVELS.map((level) => {
            const right = scored.filter((t) => isRight(t, t.filings[level - 1]!.answer.role)).length;
            return <p key={level}><span>Agent {level}</span><span className="track"><i className="busy" style={{ width: `${(right / scored.length) * 100}%` }} /></span><b>{right} of {scored.length} right</b></p>;
          })}
        </div>
      )}
      {waiting.length + filed.length === 0 && <p className="hint">No complaints yet.</p>}
      <ol>
        {[...waiting, ...filed].sort((a, b) => b.complaint.at - a.complaint.at).map((t) => (
          <li key={t.complaint.id}>
            <button aria-pressed={t === chosen} onClick={() => onChoose(t)}>
              <span>{time(t.complaint.at)} Table {t.complaint.table}</span>
              <span>{t.complaint.text}</span>
              {filed.includes(t)
                ? <span className="marks">{t.filings.map(({ level, answer }) => <i key={level} className={tone(isRight(t, answer.role))}>{level} {NAMES[answer.role]}</i>)}</span>
                : <span className="hint">With the clerk</span>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
