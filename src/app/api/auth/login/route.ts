import { ready } from "@/lib/db";
import { checkPassword, setSession } from "@/lib/auth";
import { handle, ok, fail } from "@/lib/http";
export const POST = (req: Request) =>
  handle(async () => {
    const { username, password } = await req.json().catch(() => ({}));
    if (typeof username !== "string" || typeof password !== "string") return fail("bad_login", 401);
    const c = await ready();
    const r = await c.execute({ sql: "SELECT id, pass_hash, salt FROM users WHERE username = ?", args: [username] });
    const u = r.rows[0];
    if (!u || !checkPassword(password, String(u.salt), String(u.pass_hash))) return fail("bad_login", 401);
    await setSession(Number(u.id));
    return ok({ ok: true });
  });
