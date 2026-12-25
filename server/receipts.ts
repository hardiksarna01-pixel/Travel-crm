import type { Db } from './db'

/** The signed connection from a website's own server. Off until CAPTURE_RECEIPTS=on, and nothing in the database changes before that. */
export const receiptsOn = () => process.env.CAPTURE_RECEIPTS === 'on'

/**
 * Kept apart from MIGRATIONS in db.ts, which run by themselves on the next deploy.
 * A receipt outlives its lead so that a late resend cannot bring a deleted guest back. What the guest wrote is wiped with the lead.
 */
export const RECEIPTS_SQL = [
  `CREATE TABLE IF NOT EXISTS capture_receipts (brand_id text NOT NULL REFERENCES brands(id) ON DELETE CASCADE, submission_key text NOT NULL, payload_hash text NOT NULL,
    lead_id text REFERENCES leads(id) ON DELETE SET NULL, repeat boolean NOT NULL, review text NOT NULL DEFAULT '', form_kind text NOT NULL, form_source text NOT NULL DEFAULT '', utm_campaign text NOT NULL DEFAULT '',
    details jsonb NOT NULL DEFAULT '{}', occurred_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (brand_id, submission_key))`,
  'CREATE INDEX IF NOT EXISTS capture_receipts_lead ON capture_receipts(lead_id)',
  `CREATE INDEX IF NOT EXISTS capture_receipts_campaign ON capture_receipts(brand_id, lower(utm_campaign))`,
  `CREATE OR REPLACE FUNCTION wipe_capture_receipts() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN UPDATE capture_receipts SET lead_id = NULL, details = '{}' WHERE lead_id = OLD.id; RETURN OLD; END $$`,
  'CREATE OR REPLACE TRIGGER wipe_capture_receipts BEFORE DELETE ON leads FOR EACH ROW EXECUTE FUNCTION wipe_capture_receipts()',
]

export async function addReceipts(db: Db) {
  if ((await db.query(`SELECT to_regclass('capture_receipts') AS t`)).rows[0].t) return
  await db.tx(async (q) => { await q.query('SELECT pg_advisory_xact_lock(727272)'); for (const s of RECEIPTS_SQL) await q.query(s) })
}
