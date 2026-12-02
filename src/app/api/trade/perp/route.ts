import { sessionUserId } from "@/lib/auth";
import { openPerp } from "@/lib/engine";
import { handle, ok, fail } from "@/lib/http";
export const POST = (req: Request) =>
  handle(async () => {
    const uid = await sessionUserId();
    if (!uid) return fail("login_required", 401);
    const { coinId, side, margin, leverage } = await req.json();
    if (side !== "long" && side !== "short") return fail("bad_request");
    return ok(await openPerp(uid, String(coinId), side, Number(margin), Number(leverage)));
  });
