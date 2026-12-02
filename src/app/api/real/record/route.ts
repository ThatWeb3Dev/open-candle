import { NextResponse } from "next/server";
import { ready } from "@/lib/db";
import { isPubkey, rpc } from "@/lib/solana";
import { RealError } from "@/lib/jup";
import { realHandle } from "../_h";

// Stores a confirmed real swap for the wallet's history. Status is checked on-chain, not trusted from the client.
export const POST = (req: Request) =>
  realHandle(async () => {
    const b = await req.json();
    if (!isPubkey(b.wallet) || typeof b.signature !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(b.signature)) throw new RealError("bad_request");
    const r = await rpc<{ value: ({ confirmationStatus: string; err: unknown } | null)[] }>("getSignatureStatuses", [[b.signature], { searchTransactionHistory: true }]);
    const s = r.value[0];
    if (!s || s.err || s.confirmationStatus === "processed") throw new RealError("not_confirmed");
    const c = await ready();
    await c.execute({
      sql: "INSERT OR IGNORE INTO real_swaps (signature, wallet, input_symbol, output_symbol, in_amount, out_amount, usd, fee_bps, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      args: [b.signature, b.wallet, String(b.inSymbol ?? "").slice(0, 16), String(b.outSymbol ?? "").slice(0, 16), Number(b.inAmount) || 0, Number(b.outAmount) || 0, Number(b.usd) || 0, Number(b.feeBps) || 0, Date.now()],
    });
    return NextResponse.json({ ok: true });
  });
