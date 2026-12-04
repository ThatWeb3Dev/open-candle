import { NextResponse } from "next/server";
import { VersionedTransaction } from "@solana/web3.js";
import { execute, sendRaw } from "@/lib/forecast";
import { assertRegion } from "@/lib/forecast";
import { RealError, feeWallet } from "@/lib/jup";
import { USDC, ata } from "@/lib/solana";
import { realHandle } from "../../_h";
export const preferredRegion = "bom1";

// Sends the signed order to Jupiter; only when it succeeds is the signed 0.5% fee transfer broadcast.
export const POST = (req: Request) =>
  realHandle(async () => {
    assertRegion(req);
    const b = await req.json();
    if (typeof b.signedTransaction !== "string") throw new RealError("bad_request");
    let feeOk = false;
    if (typeof b.signedFee === "string") {
      try {
        const tx = VersionedTransaction.deserialize(Buffer.from(b.signedFee, "base64"));
        const fw = feeWallet();
        feeOk = !!fw && tx.message.staticAccountKeys.some((k) => k.toBase58() === ata(fw, USDC)) && tx.message.compiledInstructions.length <= 3;
      } catch {}
    }
    if (b.requireFee !== false && !feeOk) throw new RealError("bad_request");
    const signature = await execute(b.signedTransaction, b.context ?? null);
    let feeSignature: string | null = null;
    if (feeOk) feeSignature = await sendRaw(b.signedFee).catch((e) => { console.error("fee send failed", e); return null; });
    return NextResponse.json({ signature, feeSignature });
  });
