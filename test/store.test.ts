import { Pool } from 'pg';
import { addMess } from '../src/records/mess';
import { createTables, saveEvening } from '../src/records/store';
import { runEvening } from '../src/sim/restaurant';

const connectionString = process.env.DATABASE_URL;

// Needs PostgreSQL. Set DATABASE_URL to run these.
(connectionString ? describe : describe.skip)('saving to PostgreSQL', () => {
  const pool = new Pool({ connectionString });
  const evening = runEvening({ seed: 11, cause: 'expediter-overwhelmed' });
  let id: number;

  beforeAll(async () => {
    await createTables(pool);
    await createTables(pool); // Safe to run twice.
    id = await saveEvening(pool, addMess(evening.records, 11), evening.answerKey);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM records.evenings WHERE id = $1', [id]);
    await pool.end();
  });

  test('keeps every complaint and its true cause', async () => {
    const { rows } = await pool.query(
      `SELECT c.text, k.role FROM records.complaints c
       JOIN answer_key.complaint_causes k USING (evening_id, complaint_id)
       WHERE evening_id = $1`, [id],
    );
    expect(rows).toHaveLength(evening.records.complaints.length);
    expect(rows[0].role).toBe('expediter');
  });

  describe('as the clerk', () => {
    const asClerk = async (sql: string): Promise<{ rows: unknown[] }> => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE clerk');
        return await client.query(sql);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };

    test('can read the records', async () => {
      expect((await asClerk('SELECT * FROM records.plate_events')).rows.length).toBeGreaterThan(0);
    });

    test.each(['evenings', 'failures', 'complaint_causes'])('cannot read answer_key.%s', async (table) => {
      await expect(asClerk(`SELECT * FROM answer_key.${table}`)).rejects.toThrow(/permission denied/);
    });

    test('cannot change the records', async () => {
      await expect(asClerk('DELETE FROM records.complaints')).rejects.toThrow(/permission denied/);
    });
  });
});
