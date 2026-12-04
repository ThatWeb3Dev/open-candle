import { NextResponse } from "next/server";
import { buildOrder } from "@/lib/forecast";
import { assertRegion } from "@/lib/forecast";
import { RealError } from "@/lib/jup";
import { isPubkey } from "@/lib/solana";
import { realHandle } from "../../_h";
export const preferredRegion = "bom1";
export const POST = (req: Request) =>
  realHandle(async () => {
    assertRegion(req);
    const b = await req.json();
    if (!isPubkey(b.wallet)) throw new RealError("bad_wallet");
    return NextResponse.json(await buildOrder(b.wallet, String(b.marketId), Number(b.usd)));
  });
