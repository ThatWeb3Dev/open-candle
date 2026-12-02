import { NextResponse } from "next/server";
import { ready } from "@/lib/db";
import { isPubkey } from "@/lib/solana";
import { RealError } from "@/lib/jup";
import { realHandle } from "../_h";
export const dynamic = "force-dynamic";
export const GET = (req: Request) =>
  realHandle(async () => {
    const w = new URL(req.url).searchParams.get("wallet");
    if (!isPubkey(w)) throw new RealError("bad_wallet");
    const c = await ready();
    const r = await c.execute({ sql: "SELECT * FROM real_swaps WHERE wallet=? ORDER BY created_at DESC LIMIT 30", args: [w] });
    return NextResponse.json({ swaps: r.rows });
  });
