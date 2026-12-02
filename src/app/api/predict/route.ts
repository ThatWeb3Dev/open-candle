import { sessionUserId } from "@/lib/auth";
import { predict } from "@/lib/engine";
import { handle, ok, fail } from "@/lib/http";
export const POST = (req: Request) =>
  handle(async () => {
    const uid = await sessionUserId();
    if (!uid) return fail("login_required", 401);
    const { coinId, direction, stake } = await req.json();
    if (direction !== "up" && direction !== "down") return fail("bad_request");
    return ok(await predict(uid, String(coinId), direction, Number(stake)));
  });
