import { ready } from "@/lib/db";
import { hashPassword, setSession } from "@/lib/auth";
import { RULES } from "@/lib/engine";
import { handle, ok, fail } from "@/lib/http";
export const POST = (req: Request) =>
  handle(async () => {
    const { username, password } = await req.json().catch(() => ({}));
    if (typeof username !== "string" || !/^[a-zA-Z0-9_]{3,20}$/.test(username)) return fail("bad_username");
    if (typeof password !== "string" || password.length < 6 || password.length > 100) return fail("bad_password");
    const c = await ready();
    const exists = await c.execute({ sql: "SELECT 1 FROM users WHERE username = ?", args: [username] });
    if (exists.rows.length) return fail("username_taken", 409);
    const { salt, hash } = hashPassword(password);
    const r = await c.execute({
      sql: "INSERT INTO users (username, pass_hash, salt, cash, created_at) VALUES (?,?,?,?,?)",
      args: [username, hash, salt, RULES.startingCash, Date.now()],
    });
    await setSession(Number(r.lastInsertRowid));
    return ok({ ok: true });
  });
