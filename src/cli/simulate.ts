import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { addMess } from '../records/mess';
import { createTables, saveEvening } from '../records/store';
import { CAUSE_IDS } from '../sim/causes';
import { Random } from '../sim/random';
import { runEvening } from '../sim/restaurant';
import { fail, wholeNumber } from './options';

/** Runs many evenings, one failure each with some calm ones mixed in, and saves them to PostgreSQL. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { evenings: { type: 'string', default: '20' }, seed: { type: 'string', default: '1' } },
  });
  const evenings = wholeNumber(values.evenings, 'evenings', 1);
  const firstSeed = wholeNumber(values.seed, 'seed', 0);
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Set DATABASE_URL first, for example by using docker compose');

  const pool = new Pool({ connectionString });
  try {
    await createTables(pool);
    // Picked at random, so the evening's number gives the clerk no hint.
    const plans = [undefined, ...CAUSE_IDS];
    let complaints = 0;
    for (let i = 0; i < evenings; i++) {
      const seed = firstSeed + i;
      const evening = runEvening({ seed, cause: new Random(seed ^ 0x5eed).pick(plans) });
      await saveEvening(pool, addMess(evening.records, seed), evening.answerKey);
      complaints += evening.records.complaints.length;
    }
    console.log(`Saved ${evenings} evenings with ${complaints} complaints.`);
  } finally {
    await pool.end();
  }
}

main().catch(fail);
