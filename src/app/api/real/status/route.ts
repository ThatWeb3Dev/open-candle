import { NextResponse } from "next/server";
import { rpc } from "@/lib/solana";
import { RealError } from "@/lib/jup";
import { realHandle } from "../_h";
export const dynamic = "force-dynamic";
export const GET = (req: Request) =>
  realHandle(async () => {
    const sig = new URL(req.url).searchParams.get("sig") || "";
    if (!/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(sig)) throw new RealError("bad_signature");
    const r = await rpc<{ value: ({ confirmationStatus: string; err: unknown } | null)[] }>("getSignatureStatuses", [[sig], { searchTransactionHistory: true }]);
    const s = r.value[0];
    return NextResponse.json({ status: s?.confirmationStatus ?? "pending", failed: !!s?.err });
  });
