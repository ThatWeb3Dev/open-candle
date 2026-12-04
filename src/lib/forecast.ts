import "server-only";
import { PublicKey, ComputeBudgetProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { USDC, ata, rpc } from "./solana";
import { RealError, feeWallet, MAX_USD } from "./jup";
import { transferChecked } from "./perps";

// Jupiter Forecast: short BTC Up/Down rounds (5m / 15m) settled by Chainlink, traded through the Jupiter Prediction API.
const BASE = "https://api.jup.ag/prediction/v1";
const H = (): Record<string, string> => ({
  accept: "application/json",
  "content-type": "application/json",
  ...(process.env.JUPITER_API_KEY ? { "x-api-key": process.env.JUPITER_API_KEY } : {}),
});

export const PREDICT_FEE_BPS = Number(process.env.PREDICT_FEE_BPS || 50); // 0.5%
export const PREDICT_MIN = 5;

// Jupiter Forecast is not offered in some regions. Our server runs outside them, so we enforce the
// end user's country ourselves (Vercel sets x-vercel-ip-country).
const BLOCKED = (process.env.PREDICT_BLOCKED_COUNTRIES || "US,CU,IR,KP,SY").split(",").map((c) => c.trim().toUpperCase());
export function assertRegion(req: Request) {
  const c = (req.headers.get("x-vercel-ip-country") || "").toUpperCase();
  if (c && BLOCKED.includes(c)) throw new RealError("region_blocked");
}

type Market = { marketId: string; outcomeSide: "up" | "down"; tradable: boolean; openTime: number; closeTime: number; outcomeMint: string; result: string | null };
type Event = { eventId: string; tags: string[]; metadata: { title: string }; markets: Market[] };

export type Round = { eventId: string; title: string; length: string; openTime: number; closeTime: number; up: string; down: string; tradable: boolean };

const g = globalThis as unknown as { __fc?: { t: number; v: Round[] } };

export async function rounds(): Promise<Round[]> {
  if (g.__fc && Date.now() - g.__fc.t < 4000) return g.__fc.v;
  const r = await fetch(`${BASE}/events?provider=bisonfi&filter=live&includeMarkets=true&category=crypto`, { headers: H(), cache: "no-store" });
  if (!r.ok) throw new RealError("forecast_unavailable");
  const j = (await r.json()) as { data: Event[] };
  const v: Round[] = [];
  for (const e of j.data ?? []) {
    const up = e.markets.find((m) => m.outcomeSide === "up");
    const down = e.markets.find((m) => m.outcomeSide === "down");
    if (!up || !down) continue;
    v.push({
      eventId: e.eventId,
      title: e.metadata?.title ?? "Bitcoin Up/Down",
      length: e.tags.find((t) => /^\d+m$/.test(t)) ?? "",
      openTime: up.openTime * 1000,
      closeTime: up.closeTime * 1000,
      up: up.marketId,
      down: down.marketId,
      tradable: up.tradable && down.tradable,
    });
  }
  v.sort((a, b) => parseInt(a.length) - parseInt(b.length));
  g.__fc = { t: Date.now(), v };
  return v;
}

async function feeTx(wallet: string, feeAtomic: bigint) {
  const fw = feeWallet();
  if (!fw) throw new RealError("real_unavailable");
  const owner = new PublicKey(wallet);
  const { value } = await rpc<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: value.blockhash,
      instructions: [
        ComputeBudgetProgram.setComputeUnitLimit({ units: 20_000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 200_000 }),
        transferChecked(ata(wallet, USDC), USDC, ata(fw, USDC), owner, feeAtomic, 6),
      ],
    }).compileToV0Message()
  );
  return Buffer.from(tx.serialize()).toString("base64");
}

async function usdcBalance(wallet: string): Promise<bigint> {
  try {
    const r = await rpc<{ value: { amount: string } }>("getTokenAccountBalance", [ata(wallet, USDC)]);
    return BigInt(r.value.amount);
  } catch {
    return 0n;
  }
}

/** Builds the Jupiter order transaction plus a separate 0.5% fee transfer. The user signs both at once;
 *  the fee is only broadcast after the order succeeds. */
export async function buildOrder(wallet: string, marketId: string, usd: number) {
  if (!/^BISON-[1-9A-HJ-NP-Za-km-z]{32,44}-(UP|DOWN)$/.test(marketId)) throw new RealError("bad_market");
  if (!(usd >= PREDICT_MIN)) throw new RealError("under_min");
  if (usd > MAX_USD * 1.0001) throw new RealError("over_beta_cap");
  const round = (await rounds()).find((r) => r.up === marketId || r.down === marketId);
  if (!round || !round.tradable || Date.now() > round.closeTime - 5000) throw new RealError("round_closed");

  const deposit = BigInt(Math.floor(usd * 1e6));
  const fee = (deposit * BigInt(PREDICT_FEE_BPS)) / 10_000n;
  if ((await usdcBalance(wallet)) < deposit + fee) throw new RealError("insufficient_funds");

  const r = await fetch(`${BASE}/orders`, {
    method: "POST",
    headers: H(),
    body: JSON.stringify({ ownerPubkey: wallet, marketId, isBuy: true, isYes: true, depositAmount: deposit.toString(), depositMint: USDC }),
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.transaction) {
    console.error("forecast order build failed", r.status, JSON.stringify(j).slice(0, 400));
    throw new RealError(j.code === "bisonfi_market_not_tradable" ? "round_closed" : "order_build_failed", { code: j.code, message: j.message });
  }
  return {
    transaction: j.transaction as string,
    context: j.execution?.context ?? null,
    feeTransaction: await feeTx(wallet, fee),
    display: { usd, feeUsd: Number(fee) / 1e6, side: marketId.endsWith("-UP") ? "up" : "down", length: round.length, closeTime: round.closeTime, order: j.order ?? null },
  };
}

export async function execute(signedTransaction: string, context: unknown) {
  const r = await fetch(`${BASE}/execute`, { method: "POST", headers: H(), body: JSON.stringify({ signedTransaction, context }), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status !== "Success") throw new RealError("order_failed", { status: j.status, error: j.error ?? j.message });
  return j.signature as string;
}

export async function sendRaw(b64: string): Promise<string> {
  return rpc<string>("sendTransaction", [b64, { encoding: "base64", skipPreflight: false, maxRetries: 5 }]);
}

export async function positions(wallet: string) {
  const r = await fetch(`${BASE}/positions?ownerPubkey=${wallet}`, { headers: H(), cache: "no-store" });
  if (!r.ok) throw new RealError("forecast_unavailable");
  const j = (await r.json()) as { data: Record<string, unknown>[] };
  return (j.data ?? []).filter((p) => String(p.marketId ?? "").startsWith("BISON-"));
}

export async function sellOrder(wallet: string, positionPubkey: string) {
  const r = await fetch(`${BASE}/positions/${positionPubkey}`, { method: "DELETE", headers: H(), body: JSON.stringify({ ownerPubkey: wallet }), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.transaction) throw new RealError(j.code === "bisonfi_market_not_tradable" ? "round_closed" : "sell_failed", { code: j.code });
  return { transaction: j.transaction as string, context: j.execution?.context ?? null };
}
