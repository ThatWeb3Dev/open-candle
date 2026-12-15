import "server-only";
import { createClient, type Client } from "@libsql/client";

const g = globalThis as unknown as { __db?: Client; __dbReady?: Promise<void> };

// Accepts DATABASE_*, TURSO_*, or the prefixed names the Vercel Turso integration creates
// (e.g. DATABASE_TURSO_DATABASE_URL / DATABASE_TURSO_AUTH_TOKEN).
function findEnv(suffix: string): string | undefined {
  const k = Object.keys(process.env).find((n) => n.endsWith(suffix) && process.env[n]);
  return k ? process.env[k] : undefined;
}
export function dbUrl() {
  return process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || findEnv("TURSO_DATABASE_URL") || "file:open-candle.db";
}
export function dbToken() {
  return process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || findEnv("TURSO_AUTH_TOKEN") || undefined;
}

export function db(): Client {
  if (!g.__db) {
    g.__db = createClient({
      // DATABASE_* or the names the Vercel Turso integration injects
      url: dbUrl(),
      authToken: dbToken(),
    });
  }
  return g.__db;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pass_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    cash REAL NOT NULL DEFAULT 1000,
    wallet TEXT,
    created_at INTEGER NOT NULL,
    first_trade_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS spot (
    user_id INTEGER NOT NULL,
    coin_id TEXT NOT NULL,
    qty REAL NOT NULL,
    avg_cost REAL NOT NULL,
    PRIMARY KEY (user_id, coin_id)
  )`,
  `CREATE TABLE IF NOT EXISTS perps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    coin_id TEXT NOT NULL,
    side TEXT NOT NULL,
    qty REAL NOT NULL,
    entry REAL NOT NULL,
    leverage REAL NOT NULL,
    margin REAL NOT NULL,
    liq_price REAL NOT NULL,
    opened_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    close_price REAL,
    closed_at INTEGER,
    pnl REAL
  )`,
  `CREATE TABLE IF NOT EXISTS predictions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    coin_id TEXT NOT NULL,
    direction TEXT NOT NULL,
    stake REAL NOT NULL,
    start_price REAL NOT NULL,
    start_at INTEGER NOT NULL,
    end_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    end_price REAL,
    payout REAL
  )`,
  `CREATE TABLE IF NOT EXISTS trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    coin_id TEXT NOT NULL,
    side TEXT NOT NULL,
    qty REAL NOT NULL,
    price REAL NOT NULL,
    notional REAL NOT NULL,
    fee REAL NOT NULL,
    pnl REAL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    user_id INTEGER,
    lang TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS real_swaps (
    signature TEXT PRIMARY KEY,
    wallet TEXT NOT NULL,
    input_symbol TEXT,
    output_symbol TEXT,
    in_amount REAL,
    out_amount REAL,
    usd REAL,
    fee_bps INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS real_swaps_wallet ON real_swaps(wallet, created_at)`,
  `CREATE INDEX IF NOT EXISTS perps_open ON perps(status, coin_id)`,
  `CREATE INDEX IF NOT EXISTS preds_open ON predictions(status, end_at)`,
  `CREATE INDEX IF NOT EXISTS trades_user ON trades(user_id, created_at)`,
];

export async function ready(): Promise<Client> {
  const c = db();
  if (!g.__dbReady) {
    g.__dbReady = (async () => {
      for (const s of SCHEMA) await c.execute(s);
      await removeAccount(c, "Aryan", 1797337013706);
    })().catch((e) => {
      g.__dbReady = undefined;
      throw e;
    });
  }
  await g.__dbReady;
  return c;
}

/** One-off cleanup requested by the owner: removes the account "Aryan" created before the cutoff
 *  (so a new sign-up with that name later is not affected), with all of its orders and positions. */
async function removeAccount(c: Client, username: string, createdBefore: number) {
  const sel = "SELECT id FROM users WHERE username = ? COLLATE NOCASE AND created_at < ?";
  const args = [username, createdBefore];
  await c.batch(
    [
      ...["spot", "perps", "predictions", "trades", "waitlist"].map((t) => ({ sql: `DELETE FROM ${t} WHERE user_id IN (${sel})`, args })),
      { sql: "DELETE FROM users WHERE username = ? COLLATE NOCASE AND created_at < ?", args },
    ],
    "write"
  );
}
