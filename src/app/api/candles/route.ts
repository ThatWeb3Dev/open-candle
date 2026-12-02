import { getCandles } from "@/lib/market";
import { handle, ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
export const GET = (req: Request) =>
  handle(async () => {
    const u = new URL(req.url);
    const id = u.searchParams.get("id") || "";
    const tf = u.searchParams.get("tf") || "1d";
    if (!/^[a-z0-9-]{1,100}$/.test(id) || !["5m", "15m", "1d", "7d", "30d"].includes(tf)) return fail("bad_request");
    return ok(await getCandles(id, tf));
  });
