import { NextResponse } from "next/server";
import { claimTx } from "@/lib/forecast";
import { RealError } from "@/lib/jup";
import { isPubkey } from "@/lib/solana";
import { realHandle } from "../../_h";
export const POST = (req: Request) =>
  realHandle(async () => {
    const b = await req.json();
    if (!isPubkey(b.wallet) || !isPubkey(b.position)) throw new RealError("bad_request");
    return NextResponse.json(await claimTx(b.wallet, b.position));
  });
