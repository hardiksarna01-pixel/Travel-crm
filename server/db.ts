export type Row = Record<string, any>
export interface Q { query(text: string, params?: unknown[]): Promise<{ rows: Row[] }> }
export interface Db extends Q { tx<T>(fn: (q: Q) => Promise<T>): Promise<T> }

/** Netlify Database in production, or any Postgres through DATABASE_URL. */
export async function connectNetlify(): Promise<Db> {
  const { getDatabase } = await import('@netlify/database')
  const url = process.env.DATABASE_URL
  const pool = getDatabase(url ? { connectionString: url } : undefined).pool as any
  return {
    query: (t, p) => pool.query(t, p),
    async tx(fn) {
      const c = await pool.connect()
      try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r }
      catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e }
      finally { c.release() }
    },
  }
}

/** Embedded Postgres for local development and tests. */
export async function connectLocal(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite')
  const pg = dir ? new PGlite(dir) : new PGlite()
  await pg.waitReady
  return { query: (t, p) => pg.query(t, p as any[]) as any, tx: (fn) => pg.transaction((t) => fn(t as any)) as any }
}

const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, phone text NOT NULL DEFAULT '', pass_hash text NOT NULL,
    role text NOT NULL, all_brands boolean NOT NULL DEFAULT false, brand_ids text[] NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true,
    must_change boolean NOT NULL DEFAULT false, monthly_target double precision NOT NULL DEFAULT 0, last_login timestamptz, is_sample boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE sessions (token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE roles (key text PRIMARY KEY, name text NOT NULL, description text NOT NULL DEFAULT '', permissions jsonb NOT NULL, system boolean NOT NULL DEFAULT false);
  CREATE TABLE brands (id text PRIMARY KEY, slug text NOT NULL UNIQUE, name text NOT NULL, domain text NOT NULL DEFAULT '', data jsonb NOT NULL DEFAULT '{}',
    capture_key text NOT NULL UNIQUE, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE leads (id text PRIMARY KEY, ref serial, brand_id text NOT NULL REFERENCES brands(id), name text NOT NULL, phone text NOT NULL DEFAULT '', phone_norm text NOT NULL DEFAULT '',
    email text NOT NULL DEFAULT '', city text NOT NULL DEFAULT '', destination text NOT NULL DEFAULT '', travel_date text, service text NOT NULL DEFAULT 'package', nights int, adults int NOT NULL DEFAULT 2, children int NOT NULL DEFAULT 0,
    currency text NOT NULL DEFAULT 'INR', budget double precision, status text NOT NULL DEFAULT 'new', priority text NOT NULL DEFAULT 'warm', source text NOT NULL DEFAULT 'Website',
    utm_source text NOT NULL DEFAULT '', utm_medium text NOT NULL DEFAULT '', utm_campaign text NOT NULL DEFAULT '', page_url text NOT NULL DEFAULT '', message text NOT NULL DEFAULT '',
    owner_id text REFERENCES users(id) ON DELETE SET NULL, lost_reason text NOT NULL DEFAULT '', value double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), last_activity_at timestamptz NOT NULL DEFAULT now(),
    first_response_at timestamptz, closed_at timestamptz, import_id text, is_sample boolean NOT NULL DEFAULT false);
  CREATE TABLE imports (id text PRIMARY KEY, kind text NOT NULL, name text NOT NULL, added int NOT NULL DEFAULT 0, updated int NOT NULL DEFAULT 0, skipped int NOT NULL DEFAULT 0, user_id text REFERENCES users(id) ON DELETE SET NULL, undone_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX leads_import ON leads(import_id) WHERE import_id IS NOT NULL;
  CREATE INDEX leads_brand ON leads(brand_id, created_at DESC); CREATE INDEX leads_owner ON leads(owner_id, status); CREATE INDEX leads_phone ON leads(phone_norm); CREATE INDEX leads_created ON leads(created_at);
  CREATE TABLE activities (id text PRIMARY KEY, lead_id text NOT NULL REFERENCES leads(id) ON DELETE CASCADE, user_id text REFERENCES users(id) ON DELETE SET NULL, type text NOT NULL, body text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX activities_lead ON activities(lead_id, created_at DESC); CREATE INDEX activities_time ON activities(created_at DESC);
  CREATE TABLE tasks (id text PRIMARY KEY, lead_id text REFERENCES leads(id) ON DELETE CASCADE, owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, title text NOT NULL, type text NOT NULL DEFAULT 'call', due_at timestamptz NOT NULL, done_at timestamptz, booking_id text, plan text NOT NULL DEFAULT '', step text NOT NULL DEFAULT '', msg text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX tasks_booking ON tasks(booking_id) WHERE booking_id IS NOT NULL; CREATE INDEX tasks_owner ON tasks(owner_id, due_at) WHERE done_at IS NULL; CREATE INDEX tasks_lead ON tasks(lead_id);
  CREATE TABLE itineraries (id text PRIMARY KEY, ref serial, brand_id text NOT NULL REFERENCES brands(id), lead_id text REFERENCES leads(id) ON DELETE SET NULL, owner_id text REFERENCES users(id) ON DELETE SET NULL,
    title text NOT NULL DEFAULT '', destination text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'draft', theme text NOT NULL DEFAULT 'essential', doc jsonb NOT NULL, costing jsonb NOT NULL DEFAULT '{"items":[],"markup_pct":15}',
    total double precision NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'INR', fx double precision NOT NULL DEFAULT 1, share_token text UNIQUE, view_count int NOT NULL DEFAULT 0, last_viewed_at timestamptz, accepted_at timestamptz, is_template boolean NOT NULL DEFAULT false,
    version int NOT NULL DEFAULT 1, is_sample boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX itineraries_lead ON itineraries(lead_id); CREATE INDEX itineraries_time ON itineraries(updated_at DESC);
  CREATE TABLE bookings (id text PRIMARY KEY, ref serial, lead_id text REFERENCES leads(id) ON DELETE SET NULL, itinerary_id text REFERENCES itineraries(id) ON DELETE SET NULL, brand_id text NOT NULL REFERENCES brands(id), owner_id text REFERENCES users(id) ON DELETE SET NULL,
    customer text NOT NULL, phone text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', destination text NOT NULL DEFAULT '', start_date text, end_date text, currency text NOT NULL DEFAULT 'INR', fx double precision NOT NULL DEFAULT 1, total double precision NOT NULL DEFAULT 0, cost double precision NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'confirmed',
    schedule jsonb NOT NULL DEFAULT '[]', travellers jsonb NOT NULL DEFAULT '[]', bills jsonb NOT NULL DEFAULT '[]', notes text NOT NULL DEFAULT '', is_sample boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX bookings_lead ON bookings(lead_id);
  CREATE TABLE payments (id text PRIMARY KEY, booking_id text NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, amount double precision NOT NULL, inr double precision NOT NULL, mode text NOT NULL, account text NOT NULL DEFAULT '', reference text NOT NULL DEFAULT '', paid_at text NOT NULL, note text NOT NULL DEFAULT '', user_id text REFERENCES users(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX payments_booking ON payments(booking_id);
  CREATE TABLE invoices (id text PRIMARY KEY, kind text NOT NULL, series text NOT NULL, seq int NOT NULL, number text NOT NULL UNIQUE, brand_id text NOT NULL REFERENCES brands(id), booking_id text REFERENCES bookings(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'issued', cancel_reason text NOT NULL DEFAULT '', issued_on text NOT NULL, doc jsonb NOT NULL, taxable double precision NOT NULL, cgst double precision NOT NULL, sgst double precision NOT NULL, igst double precision NOT NULL, tcs double precision NOT NULL, total double precision NOT NULL,
    token text NOT NULL UNIQUE, user_id text REFERENCES users(id) ON DELETE SET NULL, is_sample boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (series, seq));
  CREATE INDEX invoices_booking ON invoices(booking_id); CREATE INDEX invoices_day ON invoices(issued_on DESC);
  CREATE TABLE feedback (id text PRIMARY KEY, token text NOT NULL UNIQUE, form_id text NOT NULL, form_name text NOT NULL DEFAULT '', brand_id text NOT NULL REFERENCES brands(id), booking_id text REFERENCES bookings(id) ON DELETE SET NULL, lead_id text REFERENCES leads(id) ON DELETE SET NULL,
    customer text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', rating int, nps int, answers jsonb NOT NULL DEFAULT '[]', publish boolean NOT NULL DEFAULT false, user_id text REFERENCES users(id) ON DELETE SET NULL,
    opened_at timestamptz, done_at timestamptz, is_sample boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX feedback_booking ON feedback(booking_id); CREATE INDEX feedback_time ON feedback(created_at DESC);
  CREATE TABLE campaigns (id text PRIMARY KEY, brand_id text NOT NULL REFERENCES brands(id), name text NOT NULL, utm_campaign text NOT NULL, platform text NOT NULL DEFAULT 'Google Ads', spend double precision NOT NULL DEFAULT 0, start_date text, end_date text, active boolean NOT NULL DEFAULT true, is_sample boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE media (id text PRIMARY KEY, name text NOT NULL DEFAULT '', mime text NOT NULL, bytes bytea NOT NULL, kind text NOT NULL DEFAULT 'photo', credit text NOT NULL DEFAULT '', source text NOT NULL DEFAULT '', user_id text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE vendors (id text PRIMARY KEY, name text NOT NULL, contact text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', phone_norm text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', city text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
    active boolean NOT NULL DEFAULT true, import_id text, is_sample boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE offers (id text PRIMARY KEY, vendor_id text NOT NULL REFERENCES vendors(id) ON DELETE CASCADE, kind text NOT NULL, tour text NOT NULL DEFAULT 'private', title text NOT NULL, destination text NOT NULL DEFAULT '', area text NOT NULL DEFAULT '', nights int,
    price double precision NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'INR', unit text NOT NULL DEFAULT 'person', valid_from text NOT NULL DEFAULT '', valid_to text NOT NULL DEFAULT '', last_departure text NOT NULL DEFAULT '', departures jsonb NOT NULL DEFAULT '[]', data jsonb NOT NULL DEFAULT '{}',
    source text NOT NULL DEFAULT '', raw text NOT NULL DEFAULT '', history jsonb NOT NULL DEFAULT '[]', before jsonb, import_id text, user_id text REFERENCES users(id) ON DELETE SET NULL, active boolean NOT NULL DEFAULT true, is_sample boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX offers_area ON offers(area, kind) WHERE active; CREATE INDEX offers_vendor ON offers(vendor_id); CREATE INDEX offers_time ON offers(updated_at DESC); CREATE INDEX offers_import ON offers(import_id) WHERE import_id IS NOT NULL;
  CREATE TABLE settings (id int PRIMARY KEY DEFAULT 1, data jsonb NOT NULL);
  CREATE TABLE audit (id text PRIMARY KEY, user_id text, user_name text NOT NULL DEFAULT '', action text NOT NULL, detail text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX audit_time ON audit(created_at DESC);
  CREATE TABLE throttle (key text PRIMARY KEY, n int NOT NULL, reset_at timestamptz NOT NULL);
  `,
  // Every website enquiry as it was sent, including the ones that join a lead already open. Also what makes a retry safe.
  `
  CREATE TABLE enquiries (id text PRIMARY KEY, brand_id text NOT NULL, lead_id text NOT NULL REFERENCES leads(id) ON DELETE CASCADE, submission_id text, hash text NOT NULL, repeat boolean NOT NULL DEFAULT false,
    consent boolean, consent_text text NOT NULL DEFAULT '', given jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  CREATE UNIQUE INDEX enquiries_once ON enquiries(brand_id, submission_id, hash) WHERE submission_id IS NOT NULL;
  CREATE INDEX enquiries_hash ON enquiries(brand_id, hash, created_at); CREATE INDEX enquiries_lead ON enquiries(lead_id, created_at DESC);
  `,
]

export async function migrate(db: Db) {
  const v = await db.query('SELECT v FROM schema_version').then((r) => r.rows[0]?.v as number, () => 0) || 0
  if (v >= MIGRATIONS.length) return
  await db.tx(async (q) => {
    await q.query('SELECT pg_advisory_xact_lock(727272)')
    await q.query('CREATE TABLE IF NOT EXISTS schema_version (v int NOT NULL)')
    const cur = (await q.query('SELECT v FROM schema_version')).rows[0]?.v ?? 0
    for (let i = cur; i < MIGRATIONS.length; i++) for (const s of MIGRATIONS[i].split(/;\s*(?:\n|$|(?=CREATE))/)) if (s.trim()) await q.query(s)
    await q.query('DELETE FROM schema_version'); await q.query('INSERT INTO schema_version VALUES ($1)', [MIGRATIONS.length])
  })
}

/** Many rows in one statement. Columns left out keep their defaults, so every row must have the same keys. */
export async function insertAll(q: Q, table: string, rows: Row[]) {
  if (!rows.length) return
  const k = Object.keys(rows[0]).join(',')
  await q.query(`INSERT INTO ${table} (${k}) SELECT ${k} FROM jsonb_populate_recordset(null::${table}, $1::jsonb)`, [JSON.stringify(rows)])
}

/** Collects parameters so every value reaches Postgres as a bound parameter. */
export class Where {
  parts: string[] = []; params: unknown[] = []
  p(v: unknown) { this.params.push(v); return `$${this.params.length}` }
  and(sql: string) { this.parts.push(sql); return this }
  get sql() { return this.parts.length ? 'WHERE ' + this.parts.join(' AND ') : '' }
}
/** Column names come only from code, never from request keys. */
export function setClause(w: Where, patch: Row, allowed: readonly string[]) {
  return allowed.filter((k) => patch[k] !== undefined).map((k) => `${k} = ${w.p(patch[k])}`)
}
export async function insert(q: Q, table: string, row: Row) {
  const k = Object.keys(row)
  return (await q.query(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`, Object.values(row))).rows[0]
}
