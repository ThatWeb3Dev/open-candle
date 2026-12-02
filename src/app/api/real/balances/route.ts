import { NextResponse } from "next/server";
import { isPubkey, walletBalances } from "@/lib/solana";
import { RealError } from "@/lib/jup";
import { realHandle } from "../_h";
export const dynamic = "force-dynamic";
export const GET = (req: Request) =>
  realHandle(async () => {
    const w = new URL(req.url).searchParams.get("wallet");
    if (!isPubkey(w)) throw new RealError("bad_wallet");
    return NextResponse.json(await walletBalances(w));
  });
