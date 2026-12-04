import { NextResponse } from "next/server";
import { sellOrder } from "@/lib/forecast";
import { assertRegion } from "@/lib/forecast";
import { RealError } from "@/lib/jup";
import { isPubkey } from "@/lib/solana";
import { realHandle } from "../../_h";
export const preferredRegion = "bom1";
export const POST = (req: Request) =>
  realHandle(async () => {
    assertRegion(req);
    const b = await req.json();
    if (!isPubkey(b.wallet) || !isPubkey(b.position)) throw new RealError("bad_request");
    return NextResponse.json(await sellOrder(b.wallet, b.position));
  });
