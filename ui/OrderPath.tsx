import type { Minutes } from '../src/sim/types';
import { NAMES } from './parts';
import { time, type CourseRun } from './replay';

interface Bar { from: Minutes; to: Minutes; kind: 'busy' | 'wait' | 'bad'; says: string }

/** One course as bars on a shared clock: each item cooking, then the call, then the pickup. Trouble is red. */
export function OrderPath({ run }: { run: CourseRun }) {
  const ready = Math.max(...run.parts.map((part) => part.finishedAt));
  const starts = Math.min(...run.parts.map((part) => part.startedAt));
  const slow = (from: Minutes, to: Minutes): Bar['kind'] => (to - from >= 5 ? 'bad' : 'busy');
  const rows: { name: string; who: string; bars: Bar[] }[] = [
    ...run.parts.map(({ ticket, startedAt, finishedAt, trouble }) => ({
      name: ticket.item, who: NAMES[ticket.station],
      bars: [
        { from: startedAt, to: finishedAt, kind: trouble ? 'bad' as const : 'busy' as const, says: `Cooked ${time(startedAt)} to ${time(finishedAt)}, due ${time(ticket.dueAt)}` },
        { from: finishedAt, to: run.pickedUpAt, kind: 'wait' as const, says: `Waited on the pass until ${time(run.pickedUpAt)}` },
      ],
    })),
    { name: 'call the waiter', who: NAMES.expediter, bars: [{ from: ready, to: run.calledAt, kind: slow(ready, run.calledAt), says: `Everything ready ${time(ready)}, called ${time(run.calledAt)}` }] },
    { name: 'collect and serve', who: NAMES.waiter, bars: [{ from: run.calledAt, to: run.deliveredAt, kind: slow(run.calledAt, run.deliveredAt), says: `Called ${time(run.calledAt)}, served ${time(run.deliveredAt)}` }] },
  ];
  const length = run.deliveredAt - starts;
  const share = (at: Minutes): string => `${((at - starts) / length) * 100}%`;

  return (
    <div className="path">
      <p className="hint">
        Table {run.table} ordered at {time(run.enteredAt)} on {run.terminal}, holding {run.pager}. The {run.course} course was served at {time(run.deliveredAt)}.
      </p>
      <div className="rows">
        {rows.map(({ name, who, bars }, i) => (
          <div className="row" key={i}>
            <span><b>{who}</b> {name}</span>
            <div className="track">
              {bars.map(({ from, to, kind, says }) => (
                <i key={kind + from} className={kind} title={says} style={{ left: share(from), width: `max(3px, ${((to - from) / length) * 100}%)` }} />
              ))}
            </div>
          </div>
        ))}
        <div className="row ends"><span /><div><span>{time(starts)}</span><span className="key"><i className="busy" /> working <i className="wait" /> waiting on the pass <i className="bad" /> went wrong</span><span>{time(run.deliveredAt)}</span></div></div>
      </div>
      {run.troubles.length > 0
        ? <ul className="troubles">{[...new Set(run.troubles.map((t) => t.says))].map((says) => <li key={says}>{says}</li>)}</ul>
        : <p className="hint">Nothing went wrong with this course.</p>}
    </div>
  );
}

