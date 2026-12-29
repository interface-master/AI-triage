import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { CAUSES } from '../sim/causes';
import type { AnswerKey, Records } from './types';

const SCHEMA = path.join(__dirname, '../../db/schema.sql');
const OPENING_TIME = Date.UTC(2027, 0, 8, 17, 0);

export async function createTables(pool: Pool): Promise<void> {
  await pool.query(await readFile(SCHEMA, 'utf8'));
}

/** Saves one evening in a single transaction and returns its id. */
export async function saveEvening(pool: Pool, records: Records, answerKey: AnswerKey): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: number }>(
      'INSERT INTO records.evenings (opened_at) VALUES ($1::timestamp) RETURNING id', [clock(0)],
    );
    const id = (rows[0] as { id: number }).id;

    await insert(client, id, 'records.seatings', records.seatings.map((r) => ({ table_no: r.table, party_size: r.partySize, at: clock(r.at) })));
    await insert(client, id, 'records.orders', records.orders.map((r) => ({
      order_id: r.orderId, dish_id: r.dishId, table_no: r.table, seat: r.seat, dish: r.dish,
      course: r.course, waiter_note: r.waiterNote, entered_at: clock(r.enteredAt), terminal: r.terminal, pager: r.pager,
    })));
    await insert(client, id, 'records.station_tickets', records.tickets.map((r) => ({
      component_id: r.componentId, dish_id: r.dishId, order_id: r.orderId, station: r.station, item: r.item,
      note: r.note, due_at: clock(r.dueAt), burner: r.burner, supplier: r.supplier, lot: r.lot,
      tub: r.tub, prep_batch: r.prepBatch, washer: r.washer, shelf: r.shelf, rack: r.rack,
    })));
    await insert(client, id, 'records.plate_events', records.events.map((r) => ({
      role: r.role, event: r.event, at: clock(r.at), table_no: r.table, order_id: r.orderId,
      course: r.course, component_id: r.componentId,
    })));
    await insert(client, id, 'records.supplies', records.supplies.map((r) => ({ ...r, at: clock(r.at) })));
    await insert(client, id, 'records.equipment_readings', records.readings.map((r) => ({ ...r, at: clock(r.at) })));
    await insert(client, id, 'records.complaints', records.complaints.map((r) => ({
      complaint_id: r.id, table_no: r.table, seat: r.seat, order_id: r.orderId, text: r.text, at: clock(r.at),
    })));

    await insert(client, id, 'answer_key.evenings', [{ seed: answerKey.seed }]);
    await insert(client, id, 'answer_key.failures', answerKey.failures.map((f) => ({
      cause: f.cause, role: CAUSES[f.cause].role, starts_at: clock(f.startsAt), ends_at: clock(f.endsAt),
    })));
    await insert(client, id, 'answer_key.complaint_causes', answerKey.complaintCauses.map((c) => ({
      complaint_id: c.complaintId, cause: c.cause, role: c.cause && CAUSES[c.cause].role,
    })));
    await client.query('COMMIT');
    return id;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

type Table = `records.${string}` | `answer_key.${string}`;

/** Inserts rows in one statement. Table names are only ever the literals above. */
async function insert(client: PoolClient, eveningId: number, table: Table, rows: object[]): Promise<void> {
  if (rows.length === 0) return;
  const withEvening = rows.map((row) => ({ evening_id: eveningId, ...row }));
  await client.query(
    `INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
    [JSON.stringify(withEvening)],
  );
}

/** Minutes since opening, as a time on the restaurant's wall clock. */
export function clock(minutes: number): string {
  return new Date(OPENING_TIME + minutes * 60_000).toISOString().replace('Z', '');
}
