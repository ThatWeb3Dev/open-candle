import { NextResponse } from "next/server";
import { positions } from "@/lib/forecast";
import { RealError } from "@/lib/jup";
import { isPubkey } from "@/lib/solana";
import { realHandle } from "../../_h";
export const preferredRegion = "bom1";
export const dynamic = "force-dynamic";
export const GET = (req: Request) =>
  realHandle(async () => {
    const w = new URL(req.url).searchParams.get("wallet");
    if (!isPubkey(w)) throw new RealError("bad_wallet");
    return NextResponse.json({ positions: await positions(w) });
  });
