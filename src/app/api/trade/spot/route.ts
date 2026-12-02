import { sessionUserId } from "@/lib/auth";
import { spotOrder } from "@/lib/engine";
import { handle, ok, fail } from "@/lib/http";
export const POST = (req: Request) =>
  handle(async () => {
    const uid = await sessionUserId();
    if (!uid) return fail("login_required", 401);
    const { coinId, side, usd } = await req.json();
    if (side !== "buy" && side !== "sell") return fail("bad_request");
    return ok(await spotOrder(uid, String(coinId), side, Number(usd)));
  });
