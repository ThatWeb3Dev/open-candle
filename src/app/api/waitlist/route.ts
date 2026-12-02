import { ready } from "@/lib/db";
import { sessionUserId } from "@/lib/auth";
import { handle, ok, fail } from "@/lib/http";

// Early-access list for real trading. Email is optional for the product and only collected here.
export const POST = (req: Request) =>
  handle(async () => {
    const { email, lang } = await req.json().catch(() => ({}));
    if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return fail("bad_email");
    const c = await ready();
    const uid = await sessionUserId();
    await c.execute({
      sql: "INSERT INTO waitlist (email, user_id, lang, created_at) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET user_id = COALESCE(excluded.user_id, waitlist.user_id)",
      args: [email.trim().toLowerCase(), uid, typeof lang === "string" ? lang.slice(0, 8) : null, Date.now()],
    });
    return ok({ ok: true });
  });
