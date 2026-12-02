import { NextResponse } from "next/server";
import { swapTransaction, RealError } from "@/lib/jup";
import { isPubkey } from "@/lib/solana";
import { realHandle } from "../_h";
export const POST = (req: Request) =>
  realHandle(async () => {
    const { quoteResponse, wallet } = await req.json();
    if (!isPubkey(wallet)) throw new RealError("bad_wallet");
    if (!quoteResponse || typeof quoteResponse !== "object") throw new RealError("bad_quote");
    return NextResponse.json(await swapTransaction(quoteResponse, wallet));
  });
