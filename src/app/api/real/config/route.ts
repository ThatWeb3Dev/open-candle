import { NextResponse } from "next/server";
import { FEE_BPS, MAX_USD, feeAccountFor, feeWallet } from "@/lib/jup";
import { USDC, WSOL, ata } from "@/lib/solana";
export const dynamic = "force-dynamic";
export async function GET() {
  const w = feeWallet();
  let usdc = false, sol = false;
  try {
    usdc = !!(await feeAccountFor(WSOL, USDC));
    sol = !!(await feeAccountFor(USDC, WSOL));
  } catch {}
  return NextResponse.json({
    feeBps: FEE_BPS,
    maxUsd: MAX_USD,
    feeWallet: w,
    feeAccounts: w ? { usdc: { address: ata(w, USDC), ready: usdc }, sol: { address: ata(w, WSOL), ready: sol } } : null,
  });
}
