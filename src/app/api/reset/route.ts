import { ready } from "@/lib/db";
import { sessionUserId } from "@/lib/auth";
import { RULES } from "@/lib/engine";
import { handle, ok, fail } from "@/lib/http";

// "Freedom to fail": wipe the demo account back to $1,000. The leaderboard clock restarts too.
export const POST = () =>
  handle(async () => {
    const uid = await sessionUserId();
    if (!uid) return fail("login_required", 401);
    const c = await ready();
    await c.batch(
      [
        { sql: "DELETE FROM spot WHERE user_id=?", args: [uid] },
        { sql: "DELETE FROM perps WHERE user_id=?", args: [uid] },
        { sql: "DELETE FROM predictions WHERE user_id=?", args: [uid] },
        { sql: "DELETE FROM trades WHERE user_id=?", args: [uid] },
        { sql: "UPDATE users SET cash=?, first_trade_at=NULL WHERE id=?", args: [RULES.startingCash, uid] },
      ],
      "write"
    );
    return ok({ ok: true });
  });
