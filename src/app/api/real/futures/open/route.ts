import { NextResponse } from "next/server";
import { openPosition, type PerpMarket } from "@/lib/perps";
import { RealError } from "@/lib/jup";
import { isPubkey } from "@/lib/solana";
import { realHandle } from "../../_h";
export const POST = (req: Request) =>
  realHandle(async () => {
    const b = await req.json();
    if (!isPubkey(b.wallet)) throw new RealError("bad_wallet");
    return NextResponse.json(
      await openPosition({
        wallet: b.wallet,
        market: String(b.market) as PerpMarket,
        side: b.side,
        marginUsd: Number(b.margin),
        leverage: Number(b.leverage),
        pay: b.pay === "SOL" ? "SOL" : "USDC",
      })
    );
  });
