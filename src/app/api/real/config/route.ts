import { NextResponse } from "next/server";
import { FEE_BPS, MAX_USD, feeAccountFor, feeWallet } from "@/lib/jup";
import { USDC, WSOL, ata } from "@/lib/solana";
import { FUTURES_FEE_BPS_OF_MARGIN, MIN_MARGIN, MAX_LEVERAGE } from "@/lib/perps";
import { PREDICT_FEE_BPS, PREDICT_MIN } from "@/lib/forecast";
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
    futures: { feeBpsOfMargin: FUTURES_FEE_BPS_OF_MARGIN, minMargin: MIN_MARGIN, maxLeverage: MAX_LEVERAGE },
    predict: { feeBps: PREDICT_FEE_BPS, min: PREDICT_MIN },
    feeWallet: w,
    feeAccounts: w ? { usdc: { address: ata(w, USDC), ready: usdc }, sol: { address: ata(w, WSOL), ready: sol } } : null,
  });
}
