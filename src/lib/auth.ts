import "server-only";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { ready } from "./db";

// SESSION_SECRET if set; otherwise derived from the (secret) database token so production never uses a known value
const SECRET =
  process.env.SESSION_SECRET ||
  (process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN
    ? createHash("sha256").update("oc-session:" + (process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN)).digest("hex")
    : "dev-only-secret-change-me");
const COOKIE = "oc_session";
const TTL = 1000 * 60 * 60 * 24 * 60; // 60 days

export function hashPassword(pw: string, salt = randomBytes(16).toString("hex")) {
  return { salt, hash: scryptSync(pw, salt, 64).toString("hex") };
}

export function checkPassword(pw: string, salt: string, hash: string) {
  const a = scryptSync(pw, salt, 64);
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function sign(payload: string) {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export async function setSession(userId: number) {
  const payload = `${userId}.${Date.now() + TTL}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TTL / 1000,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export async function sessionUserId(): Promise<number | null> {
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return null;
  const [id, exp, sig] = v.split(".");
  if (!id || !exp || !sig) return null;
  const expected = sign(`${id}.${exp}`);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now()) return null;
  return Number(id);
}

export type User = { id: number; username: string; cash: number; wallet: string | null; created_at: number; first_trade_at: number | null };

export async function currentUser(): Promise<User | null> {
  const id = await sessionUserId();
  if (!id) return null;
  const c = await ready();
  const r = await c.execute({ sql: "SELECT id, username, cash, wallet, created_at, first_trade_at FROM users WHERE id = ?", args: [id] });
  const row = r.rows[0];
  if (!row) return null;
  return {
    id: Number(row.id),
    username: String(row.username),
    cash: Number(row.cash),
    wallet: row.wallet ? String(row.wallet) : null,
    created_at: Number(row.created_at),
    first_trade_at: row.first_trade_at == null ? null : Number(row.first_trade_at),
  };
}
