import { useEffect, useState } from 'react';
import type { Answer } from '../src/clerk/agent';
import { CAUSES } from '../src/sim/causes';
import { isRight, newFacts, promptFor, type Filing, type Ticket } from './clerk';
import { tone } from './KitchenMap';
import { askLocalModel, CAN_ASK, USUAL_MODEL } from './local-model';
import { OrderPath } from './OrderPath';
import { NAMES } from './parts';
import { ownerOf, time } from './replay';

type AIAnswer = Answer | 'asking' | { error: string };

/** One complaint from start to finish: what happened to the order, and where each agent sent the ticket. */
export function TicketStory({ ticket }: { ticket: Ticket }) {
  const { complaint, cause, run, filings } = ticket;
  const [model, setModel] = useState(USUAL_MODEL);
  const [ai, setAI] = useState<Record<number, AIAnswer>>({});
  const asking = Object.values(ai).includes('asking');

  /** One at a time, because a computer can usually run only one local model. */
  const ask = async (): Promise<void> => {
    setAI({});
    for (const filing of filings) {
      setAI((was) => ({ ...was, [filing.level]: 'asking' }));
      let answer: AIAnswer;
      try {
        answer = await askLocalModel(model.trim(), filing);
      } catch (error) {
        answer = { error: error instanceof Error ? error.message : String(error) };
      }
      setAI((was) => ({ ...was, [filing.level]: answer }));
      if ('error' in answer) return;
    }
  };

  return (
    <section className="story" aria-label="The chosen ticket">
      <header>
        <h2>“{complaint.text}”</h2>
        <p>Table {complaint.table}, {time(complaint.at)}</p>
      </header>
      <div className="truth">
        <h3>What really happened</h3>
        <p>
          {cause ? <>{CAUSES[cause].summary} The ticket belongs with <b>{NAMES[ownerOf(cause)]}</b>.</> : 'Nothing was broken. This was ordinary bad luck, so there is no right answer.'}
          {' '}<span className="hint">Only you can see this. The agents can’t.</span>
        </p>
        {run && <OrderPath run={run} />}
      </div>

      <h3>Where each agent filed it</h3>
      <div className="agents">
        {filings.map((filing) => <Agent key={filing.level} ticket={ticket} filing={filing} ai={ai[filing.level]} />)}
      </div>
      <p className="hint">These three answers come from hand-written rules, not AI.{!CAN_ASK && ' To ask a real model, run this page from the repository.'}</p>
      {CAN_ASK && (
        <form className="ask" onSubmit={(event) => { event.preventDefault(); void ask(); }}>
          <label htmlFor="model">Ask a model in Ollama about this ticket</label>
          <input id="model" value={model} onChange={(event) => setModel(event.target.value)} spellCheck={false} />
          <button disabled={asking || !model.trim()}>{asking ? 'Asking…' : 'Ask all three'}</button>
        </form>
      )}
    </section>
  );
}

const TITLES = { 1: 'Sees the complaint', 2: 'Also sees the logs', 3: 'Also sees other tickets' };

function Agent({ ticket, filing, ai }: { ticket: Ticket; filing: Filing; ai: AIAnswer | undefined }) {
  const { level, answer } = filing;
  return (
    <article>
      <h4><b>Agent {level}</b> {TITLES[level]}</h4>
      <ul>{newFacts(filing).map((fact) => <li key={fact}>{fact}</li>)}</ul>
      <Verdict ticket={ticket} answer={answer} />
      {ai === 'asking' && <p className="ai">The model is reading…</p>}
      {ai && ai !== 'asking' && ('error' in ai ? <p className="ai wrong-text">{ai.error}</p> : <div className="ai"><h5>The model’s answer</h5><Verdict ticket={ticket} answer={ai} /></div>)}
      <Prompt filing={filing} />
    </article>
  );
}

function Verdict({ ticket, answer }: { ticket: Ticket; answer: Answer }) {
  const right = isRight(ticket, answer.role);
  return (
    <>
      <p>{answer.reason}</p>
      <p className={`verdict ${tone(right)}`}>
        <b>Filed to {NAMES[answer.role]}</b>
        {right === null ? 'Nothing was broken' : right ? 'Right' : `Wrong. ${NAMES[answer.role]} would send it back.`}
      </p>
    </>
  );
}

/** Built only when opened, because finding similar past tickets takes a moment. */
function Prompt({ filing }: { filing: Filing }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [filing]);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Read what an AI agent {filing.level} is sent</summary>
      {open && <pre tabIndex={0}>{promptFor(filing)}</pre>}
    </details>
  );
}
