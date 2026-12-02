import { liquidationMap } from "@/lib/pulse";
import { handle, ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
const MAP: Record<string, string> = { solana: "SOL", "jupiter-exchange-solana": "JUP", bonk: "BONK", dogwifcoin: "WIF", "jito-governance-token": "JTO", "pyth-network": "PYTH", bitcoin: "BTC", ethereum: "ETH" };
export const GET = (req: Request) =>
  handle(async () => {
    const coin = new URL(req.url).searchParams.get("coin") || "solana";
    if (!MAP[coin]) return fail("bad_request");
    return ok(await liquidationMap(coin, MAP[coin]));
  });
