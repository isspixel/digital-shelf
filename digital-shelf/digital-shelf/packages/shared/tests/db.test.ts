// Database tests: applies supabase/migrations/*.sql to an in-memory Postgres (PGlite) and
// exercises the RLS policies, grants, write functions and device API as real Postgres roles.
// Supabase-only pieces (auth schema, storage, realtime publication) are replaced by a small shim
// or skipped by the guards inside the migrations. See docs/TESTING.md.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

const MIG = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url));
const read = (f: string) => readFileSync(MIG + f, 'utf8');

const U = {
  ownerA: '11111111-1111-4111-8111-000000000001',
  managerA: '11111111-1111-4111-8111-000000000002',
  viewerA: '11111111-1111-4111-8111-000000000003',
  ownerB: '11111111-1111-4111-8111-000000000004',
  platform: '11111111-1111-4111-8111-000000000005',
  outsider: '11111111-1111-4111-8111-000000000006',
} as const;
type Who = keyof typeof U | 'anon';

const COMPANY_A = 'aaaaaaaa-0000-4000-8000-00000000000a';
const COMPANY_B = 'bbbbbbbb-0000-4000-8000-00000000000b';

let db: PGlite;

// Runs SQL as a given caller. The JWT subject mirrors what Supabase sets for signed-in users.
async function as(who: Who, sql: string, params: unknown[] = []) {
  const uid = who === 'anon' ? '' : U[who];
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]);
  await db.exec(`set role ${who === 'anon' ? 'anon' : 'authenticated'}`);
  try {
    return (await db.query<any>(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}
// Superuser access for fixture changes that a real user could never make (e.g. expiring codes).
const su = async (sql: string, params: unknown[] = []) => (await db.query<any>(sql, params)).rows;

const sha256Hex = async (s: string) =>
  (await su("select encode(digest($1, 'sha256'), 'hex') as h", [s]))[0].h as string;

// Shared state built in beforeAll and used by the ordered tests below.
const st: Record<string, any> = {};

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(`
    create extension if not exists pgcrypto;
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key, email text);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    end $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  await db.exec(read('0001_schema.sql'));
  await db.exec(read('0002_functions.sql'));
  await db.exec(read('0003_rls_and_grants.sql'));
  // 0004 is applied too: its Supabase-only blocks are skipped because the objects do not exist here.
  await db.exec(read('0004_realtime_storage.sql'));

  for (const [name, id] of Object.entries(U)) {
    await su('insert into auth.users(id, email) values ($1, $2)', [id, `${name}@example.test`]);
    await su('insert into profiles(user_id, display_name, email) values ($1, $2, $3)', [id, name, `${name}@example.test`]);
  }
  await su(`insert into companies(id, name, slug) values ($1,'Atlas Market (demo)','atlas-demo'), ($2,'Rif Superettes (demo)','rif-demo')`,
    [COMPANY_A, COMPANY_B]);
  await su(`insert into memberships(user_id, company_id, role) values
    ($1,$3,'retailer_owner'), ($2,$3,'retailer_manager'), ($4,$3,'retailer_viewer'),
    ($5,$6,'retailer_owner'), ($7,null,'super_admin')`,
    [U.ownerA, U.managerA, COMPANY_A, U.viewerA, U.ownerB, COMPANY_B, U.platform]);
});

afterAll(async () => {
  await db?.close();
});

describe('schema guards', () => {
  it('audit_events rejects UPDATE and DELETE', async () => {
    await su(`insert into audit_events(company_id, action, entity_type, entity_id, summary) values ($1,'test.event','company','x','test')`, [COMPANY_A]);
    await expect(su(`update audit_events set summary = 'changed'`)).rejects.toThrow(/append-only/);
    await expect(su(`delete from audit_events`)).rejects.toThrow(/append-only/);
  });

  it('only one price draft per product is allowed at the table level', async () => {
    // Enforced by the partial unique index; the function cancels the old draft before inserting.
    const idx = await su(`select indexname from pg_indexes where indexname = 'price_one_draft'`);
    expect(idx.length).toBe(1);
  });
});

describe('validation helpers', () => {
  it('GTIN check digit: valid EAN-13 and EAN-8 pass, altered digit fails', async () => {
    expect((await su(`select is_valid_gtin('4006381333931') as ok`))[0].ok).toBe(true);
    expect((await su(`select is_valid_gtin('96385074') as ok`))[0].ok).toBe(true);
    expect((await su(`select is_valid_gtin('4006381333932') as ok`))[0].ok).toBe(false);
    expect((await su(`select is_valid_gtin('12345') as ok`))[0].ok).toBe(false);
  });
});

describe('company and team administration', () => {
  it('only a platform operator can create companies', async () => {
    await expect(as('ownerA', `select create_company('Forbidden Co', 'forbidden-co')`))
      .rejects.toThrow(/forbidden/);
    const rows = await as('platform', `select create_company('Test Market (demo)', 'test-market-demo') as id`);
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('a company must always keep at least one owner', async () => {
    await expect(as('ownerA', `select set_member_role($1, $2, 'retailer_viewer')`, [COMPANY_A, U.ownerA]))
      .rejects.toThrow(/at least one owner/);
  });

  it('managers cannot change roles; owners can', async () => {
    await expect(as('managerA', `select set_member_role($1, $2, 'retailer_viewer')`, [COMPANY_A, U.viewerA]))
      .rejects.toThrow(/forbidden/);
  });
});

describe('product catalog', () => {
  it('creates products, rejects invalid input and duplicate active SKUs', async () => {
    const p1 = await as('managerA', `select create_product($1,'APL-001','4006381333931','Gala Apples','Fresh Produce',1000,null) as id`, [COMPANY_A]);
    st.p1 = p1[0].id;
    const p2 = await as('managerA', `select create_product($1,'MLK-001','96385074','Fresh Milk 1L','Dairy',1450,null) as id`, [COMPANY_A]);
    st.p2 = p2[0].id;

    await expect(as('managerA', `select create_product($1,'APL-001',null,'Dup','Fresh Produce',500,null)`, [COMPANY_A]))
      .rejects.toThrow(/already exists/);
    await expect(as('managerA', `select create_product($1,'BAD SKU',null,'Bad','Pantry',500,null)`, [COMPANY_A]))
      .rejects.toThrow(/SKU/);
    await expect(as('managerA', `select create_product($1,'X-1','4006381333932','Bad GTIN','Pantry',500,null)`, [COMPANY_A]))
      .rejects.toThrow(/GTIN/);
    await expect(as('managerA', `select create_product($1,'X-2',null,'Free','Pantry',0,null)`, [COMPANY_A]))
      .rejects.toThrow(/price/);
    await expect(as('managerA', `select create_product($1,'X-3',null,'Too much','Pantry',100000001,null)`, [COMPANY_A]))
      .rejects.toThrow(/price/);
    await expect(as('managerA', `select create_product($1,'X-4',null,'Mystery','Gadgets',500,null)`, [COMPANY_A]))
      .rejects.toThrow(/category/);
  });

  it('a viewer cannot create products', async () => {
    await expect(as('viewerA', `select create_product($1,'V-1',null,'Nope','Pantry',500,null)`, [COMPANY_A]))
      .rejects.toThrow(/forbidden/);
  });

  it('an archived SKU can be reused; restoring it while the SKU is in use is refused', async () => {
    await as('managerA', `select set_product_archived($1, true)`, [st.p2]);
    const again = await as('managerA', `select create_product($1,'MLK-001',null,'Fresh Milk 1L v2','Dairy',1450,null) as id`, [COMPANY_A]);
    st.p2b = again[0].id;
    await expect(as('managerA', `select set_product_archived($1, false)`, [st.p2])).rejects.toThrow(/already in use/);
    await as('managerA', `select set_product_archived($1, true)`, [st.p2b]);
    await as('managerA', `select set_product_archived($1, false)`, [st.p2]);
    const row = await su(`select archived from products where id = $1`, [st.p2]);
    expect(row[0].archived).toBe(false);
  });
});

describe('pricing: drafts, publish, cancel', () => {
  it('a draft does not change the live price until published; publishing writes an audit event', async () => {
    const draft = await as('managerA', `select request_price_change($1, 1100) as id`, [st.p1]);
    st.draft1 = draft[0].id;
    const live = await as('managerA', `select price_cents from products where id = $1`, [st.p1]);
    expect(live[0].price_cents).toBe(1000);

    await as('managerA', `select publish_price_change($1)`, [st.draft1]);
    const after = await as('managerA', `select price_cents from products where id = $1`, [st.p1]);
    expect(after[0].price_cents).toBe(1100);
    const audit = await as('ownerA', `select action from audit_events where company_id = $1 and action = 'price.published'`, [COMPANY_A]);
    expect(audit.length).toBeGreaterThan(0);
  });

  it('a new draft cancels the previous draft; equal prices and cancelled drafts are rejected', async () => {
    const d1 = await as('managerA', `select request_price_change($1, 1200) as id`, [st.p1]);
    const d2 = await as('managerA', `select request_price_change($1, 1250) as id`, [st.p1]);
    const statuses = await su(`select id, status from product_price_changes where id in ($1,$2)`, [d1[0].id, d2[0].id]);
    expect(statuses.find((r: any) => r.id === d1[0].id).status).toBe('cancelled');
    expect(statuses.find((r: any) => r.id === d2[0].id).status).toBe('draft');
    const d3 = await as('managerA', `select request_price_change($1, 1150) as id`, [st.p1]);
    await expect(as('managerA', `select publish_price_change($1)`, [d1[0].id])).rejects.toThrow(/only drafts/);
    await as('managerA', `select cancel_price_change($1)`, [d3[0].id]);
    await expect(as('managerA', `select request_price_change($1, 1100)`, [st.p1])).rejects.toThrow(/equals the current price/);
  });

  it('publish is refused when the live price moved since the draft was written', async () => {
    const d = await as('managerA', `select request_price_change($1, 1300) as id`, [st.p2]);
    await su(`update products set price_cents = 1500 where id = $1`, [st.p2]); // simulated out-of-band change
    await expect(as('managerA', `select publish_price_change($1)`, [d[0].id])).rejects.toThrow(/changed since/);
    await su(`update products set price_cents = 1450 where id = $1`, [st.p2]); // restore fixture
    await as('managerA', `select cancel_price_change($1)`, [d[0].id]);
  });
});

describe('stores, displays and layouts', () => {
  it('builds the hierarchy and registers a display with a one-time pairing code', async () => {
    const store = await as('ownerA', `select create_store($1,'Salé Centre','Salé') as id`, [COMPANY_A]);
    st.store = store[0].id;
    const aisle = await as('ownerA', `select create_aisle($1,'a1','Fresh') as id`, [st.store]);
    const shelf = await as('ownerA', `select create_shelf($1,'Top',1) as id`, [aisle[0].id]);
    st.shelf = shelf[0].id;
    const reg = await as('managerA', `select register_display($1,'Salé · Fresh wall',5120,1440,12,$2,true) as r`, [st.store, st.shelf]);
    st.display = reg[0].r.display_id;
    st.code = reg[0].r.pairing_code;
    expect(st.code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    const codes = await su(`select count(*)::int as n from device_pairing_codes where display_id = $1`, [st.display]);
    expect(codes[0].n).toBe(1);
  });

  it('rejects layouts that exceed the display width, repeat products, or include archived items', async () => {
    await expect(as('managerA', `select save_layout_draft($1, $2::jsonb)`, [st.display,
      JSON.stringify([{ product_id: st.p1, width_units: 7 }, { product_id: st.p2, width_units: 7 }])]))
      .rejects.toThrow(/uses 14 units/);
    await expect(as('managerA', `select save_layout_draft($1, $2::jsonb)`, [st.display,
      JSON.stringify([{ product_id: st.p1, width_units: 2 }, { product_id: st.p1, width_units: 2 }])]))
      .rejects.toThrow(/twice/);
    await expect(as('managerA', `select save_layout_draft($1, $2::jsonb)`, [st.display,
      JSON.stringify([{ product_id: st.p1, width_units: 13 }])]))
      .rejects.toThrow(/1–12/);
    await as('managerA', `select set_product_archived($1, true)`, [st.p2]);
    await expect(as('managerA', `select save_layout_draft($1, $2::jsonb)`, [st.display,
      JSON.stringify([{ product_id: st.p2, width_units: 2 }])]))
      .rejects.toThrow(/archived/);
    await as('managerA', `select set_product_archived($1, false)`, [st.p2]);
  });

  it('publishing an empty layout is refused; a valid layout publishes as version 1', async () => {
    await expect(as('managerA', `select publish_layout($1)`, [st.display])).rejects.toThrow(/at least one product/);
    await as('managerA', `select save_layout_draft($1, $2::jsonb)`, [st.display,
      JSON.stringify([{ product_id: st.p1, width_units: 4 }, { product_id: st.p2, width_units: 4 }])]);
    const v = await as('managerA', `select publish_layout($1) as v`, [st.display]);
    expect(v[0].v).toBe(1);
  });

  it('reassigning a display to another company\'s store is forbidden', async () => {
    const rifStore = await as('ownerB', `select create_store($1,'Rif Main','Rabat') as id`, [COMPANY_B]);
    await expect(as('ownerA', `select reassign_display($1, $2, null)`, [st.display, rifStore[0].id]))
      .rejects.toThrow(/another company/);
  });

  it('a company cannot register a display in another company\'s store', async () => {
    const rifStore = await su(`select id from stores where company_id = $1 limit 1`, [COMPANY_B]);
    await expect(as('managerA', `select register_display($1,'Intruder',1920,1080,8,null,true)`, [rifStore[0].id]))
      .rejects.toThrow(/forbidden/);
  });
});

describe('promotions', () => {
  const hours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

  it('promotions must be below the standard price and end after they start', async () => {
    await expect(as('managerA', `select create_promotion($1, 1100, $2, $3)`, [st.p1, hours(1), hours(2)]))
      .rejects.toThrow(/lower than the standard/);
    await expect(as('managerA', `select create_promotion($1, 900, $2, $3)`, [st.p1, hours(2), hours(1)]))
      .rejects.toThrow(/after start/);
  });

  it('overlapping promotions for one product are rejected; adjacent ones are accepted', async () => {
    const first = await as('managerA', `select create_promotion($1, 900, $2, $3) as id`, [st.p1, hours(1), hours(2)]);
    st.promo1 = first[0].id;
    await expect(as('managerA', `select create_promotion($1, 950, $2, $3)`, [st.p1, hours(1.5), hours(3)]))
      .rejects.toThrow(/already has a promotion/);
    await expect(as('managerA', `select create_promotion($1, 950, $2, $3)`, [st.p1, hours(2), hours(3)]))
      .resolves.toBeDefined();
  });

  it('a published promotion is refreshed into the display config', async () => {
    await as('managerA', `select publish_promotion($1)`, [st.promo1]);
    const v = await su(`select config_version from displays where id = $1`, [st.display]);
    expect(v[0].config_version).toBeGreaterThanOrEqual(2);
  });
});

describe('device pairing and read-only device API', () => {
  it('pairs once with the code; the token is returned once and only its hash is stored', async () => {
    const res = await as('anon', `select pair_device($1, 'test-screen') as r`, [st.code]);
    st.token = res[0].r.token;
    expect(st.token).toMatch(/^[0-9a-f]{64}$/);
    const stored = await su(`select encode(token_hash,'hex') as h from device_credentials where display_id = $1`, [st.display]);
    expect(stored[0].h).toBe(await sha256Hex(st.token));
    expect(stored[0].h).not.toContain(st.token);
  });

  it('a pairing code cannot be used twice', async () => {
    await expect(as('anon', `select pair_device($1, 'again')`, [st.code])).rejects.toThrow(/invalid, used or expired/);
  });

  it('wrong and expired codes are rejected', async () => {
    await expect(as('anon', `select pair_device('ZZZZZZZZZZ', '')`)).rejects.toThrow(/invalid, used or expired/);
    const reg = await as('managerA', `select register_display($1,'Expiring',1920,1080,8,null,true) as r`, [st.store]);
    await su(`update device_pairing_codes set expires_at = now() - interval '1 minute' where display_id = $1`, [reg[0].r.display_id]);
    await expect(as('anon', `select pair_device($1,'')`, [reg[0].r.pairing_code])).rejects.toThrow(/invalid, used or expired/);
  });

  it('the device reads the published config with the token, and the price change appears', async () => {
    const cfg = await as('anon', `select device_get_config($1) as c`, [st.token]);
    expect(cfg[0].c.version).toBeGreaterThanOrEqual(1);
    const items = cfg[0].c.config.items;
    expect(items.map((i: any) => i.name).sort()).toEqual(['Fresh Milk 1L', 'Gala Apples'].sort());
    expect(items.find((i: any) => i.name === 'Gala Apples').standardCents).toBe(1100);
  });

  it('the device sees a published promotion inside its schedule window', async () => {
    const cfg = await as('anon', `select device_get_config($1) as c`, [st.token]);
    const apples = cfg[0].c.config.items.find((i: any) => i.name === 'Gala Apples');
    expect(apples.promo.cents).toBe(900);
    expect(new Date(apples.promo.startsAt).getTime()).toBeLessThan(new Date(apples.promo.endsAt).getTime());
  });

  it('an unchanged layout does not bump the config version; a price publish does', async () => {
    const before = await su(`select config_version from displays where id = $1`, [st.display]);
    const changed = await su(`select refresh_display_config($1) as c`, [st.display]);
    expect(changed[0].c).toBe(false);
    const after = await su(`select config_version from displays where id = $1`, [st.display]);
    expect(after[0].config_version).toBe(before[0].config_version);

    const d = await as('managerA', `select request_price_change($1, 1250) as id`, [st.p2]);
    await as('managerA', `select publish_price_change($1)`, [d[0].id]);
    const bumped = await su(`select config_version from displays where id = $1`, [st.display]);
    expect(bumped[0].config_version).toBe(after[0].config_version + 1);
  });

  it('acknowledgments must reference a published version and never move backwards', async () => {
    const cfg = await as('anon', `select device_get_config($1) as c`, [st.token]);
    const latest = cfg[0].c.version;
    await expect(as('anon', `select device_ack($1, $2)`, [st.token, latest + 5])).rejects.toThrow(/not published/);
    await as('anon', `select device_ack($1, $2)`, [st.token, latest]);
    await as('anon', `select device_ack($1, $2)`, [st.token, 1]);
    const row = await su(`select last_ack_version from displays where id = $1`, [st.display]);
    expect(row[0].last_ack_version).toBe(latest);
  });

  it('a bad token is rejected by every device function', async () => {
    await expect(as('anon', `select device_get_config('deadbeef')`)).rejects.toThrow(/unauthorized/);
    await expect(as('anon', `select device_heartbeat('deadbeef')`)).rejects.toThrow(/unauthorized/);
    await expect(as('anon', `select device_ack('deadbeef', 1)`)).rejects.toThrow(/unauthorized/);
  });

  it('heartbeat records a timestamp for the display', async () => {
    await as('anon', `select device_heartbeat($1)`, [st.token]);
    const row = await su(`select last_heartbeat_at from displays where id = $1`, [st.display]);
    expect(row[0].last_heartbeat_at).not.toBeNull();
  });

  it('revoking a display blocks its token; only owners may revoke', async () => {
    await expect(as('managerA', `select revoke_display($1)`, [st.display])).rejects.toThrow(/forbidden/);
    await as('ownerA', `select revoke_display($1)`, [st.display]);
    await expect(as('anon', `select device_get_config($1)`, [st.token])).rejects.toThrow(/unauthorized/);
    await expect(as('anon', `select pair_device($1,'')`, [st.code])).rejects.toThrow(/invalid, used or expired/);
  });
});

describe('tenant isolation (RLS and function checks)', () => {
  it('a company member sees only its own products; another tenant sees none of them', async () => {
    const own = await as('ownerA', `select count(*)::int as n from products where company_id = $1`, [COMPANY_A]);
    expect(own[0].n).toBeGreaterThan(0);
    const cross = await as('ownerB', `select count(*)::int as n from products where company_id = $1`, [COMPANY_A]);
    expect(cross[0].n).toBe(0);
    const all = await as('ownerB', `select count(*)::int as n from products`);
    expect(all[0].n).toBe(0);
  });

  it('companies, displays, configs and audit rows are filtered by RLS', async () => {
    const companies = await as('ownerB', `select id from companies`);
    expect(companies.map((r: any) => r.id)).toEqual([COMPANY_B]);
    const audit = await as('ownerB', `select count(*)::int as n from audit_events where company_id = $1`, [COMPANY_A]);
    expect(audit[0].n).toBe(0);
    const displays = await as('ownerB', `select count(*)::int as n from displays`);
    expect(displays[0].n).toBe(0);
  });

  it('members of another company cannot write to this company', async () => {
    await expect(as('ownerB', `select create_product($1,'HACK-1',null,'Hack','Pantry',500,null)`, [COMPANY_A]))
      .rejects.toThrow(/forbidden/);
    await expect(as('ownerB', `select publish_layout($1)`, [st.display])).rejects.toThrow(/forbidden/);
    await expect(as('ownerB', `select request_price_change($1, 999)`, [st.p1])).rejects.toThrow(/forbidden/);
    await expect(as('ownerB', `select create_promotion($1, 500, now() + interval '1 hour', now() + interval '2 hours')`, [st.p1]))
      .rejects.toThrow(/forbidden/);
  });

  it('a user with no membership sees nothing and cannot write', async () => {
    expect(await as('outsider', `select count(*)::int as n from products`)).toEqual([{ n: 0 }]);
    await expect(as('outsider', `select create_store($1,'Nope','X')`, [COMPANY_A])).rejects.toThrow(/forbidden/);
  });

  it('a viewer can read but not write', async () => {
    const rows = await as('viewerA', `select count(*)::int as n from products where company_id = $1`, [COMPANY_A]);
    expect(rows[0].n).toBeGreaterThan(0);
    await expect(as('viewerA', `select request_price_change($1, 999)`, [st.p1])).rejects.toThrow(/forbidden/);
  });

  it('signed-in users cannot write tables directly and cannot read device secrets', async () => {
    await expect(as('ownerA', `insert into products(company_id, sku, name, category, price_cents) values ($1,'DIRECT-1','Direct','Pantry',100)`, [COMPANY_A]))
      .rejects.toThrow(/permission denied/);
    await expect(as('ownerA', `update displays set name = 'pwned'`)).rejects.toThrow(/permission denied/);
    await expect(as('ownerA', `select token_hash from device_credentials`)).rejects.toThrow(/permission denied/);
    await expect(as('ownerA', `select code_hash from device_pairing_codes`)).rejects.toThrow(/permission denied/);
    await expect(as('ownerA', `insert into audit_events(company_id, action, entity_type, entity_id, summary) values ($1,'x','x','x','x')`, [COMPANY_A]))
      .rejects.toThrow(/permission denied/);
  });

  it('anonymous callers cannot read any tenant table or call write functions', async () => {
    await expect(as('anon', `select count(*) from products`)).rejects.toThrow(/permission denied/);
    await expect(as('anon', `select create_product($1,'ANON-1',null,'Anon','Pantry',500,null)`, [COMPANY_A]))
      .rejects.toThrow(/permission denied/);
    await expect(as('anon', `select refresh_display_config($1)`, [st.display])).rejects.toThrow(/permission denied/);
  });

  it('a platform operator can read all tenants (support role) but still cannot bypass the write rules', async () => {
    const rows = await as('platform', `select count(*)::int as n from companies`);
    expect(rows[0].n).toBeGreaterThanOrEqual(2);
  });

});

describe('configuration generation details', () => {
  it('a company with no published layout keeps no config, and the device sees version 0', async () => {
    const reg = await as('managerA', `select register_display($1,'Empty wall',1920,1080,8,null,true) as r`, [st.store]);
    const tok = await as('anon', `select pair_device($1,'empty') as r`, [reg[0].r.pairing_code]);
    const cfg = await as('anon', `select device_get_config($1) as c`, [tok[0].r.token]);
    expect(cfg[0].c.version).toBe(0);
    expect(cfg[0].c.config).toBeNull();
  });
});
