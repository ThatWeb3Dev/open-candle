import { NextResponse } from "next/server";
import { rpc } from "@/lib/solana";
import { realHandle } from "../_h";
export const dynamic = "force-dynamic";
export const GET = () =>
  realHandle(async () => {
    const r = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
    return NextResponse.json(r.value);
  });
