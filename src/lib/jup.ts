import "server-only";
import { USDC, WSOL, accountExists, ata, decimals, rpc } from "./solana";
import { getUniverse } from "./market";

// Jupiter Metis swap API: quote -> swap returns a ready, unsigned versioned transaction.
// With JUPITER_API_KEY set we use api.jup.ag, otherwise the keyless lite endpoint.
const BASE = () => (process.env.JUPITER_API_KEY ? "https://api.jup.ag/swap/v1" : "https://lite-api.jup.ag/swap/v1");
const HEADERS = (): Record<string, string> =>
  process.env.JUPITER_API_KEY ? { "x-api-key": process.env.JUPITER_API_KEY, accept: "application/json" } : { accept: "application/json" };

export const FEE_BPS = Number(process.env.PLATFORM_FEE_BPS || 100); // 1%
export const MAX_USD = Number(process.env.REAL_MAX_USD || 100); // beta cap per swap
export const SLIPPAGE_BPS = 50;

export class RealError extends Error {
  constructor(message: string, public detail?: unknown) {
    super(message);
  }
}

export function feeWallet(): string | null {
  const w = process.env.FEE_WALLET?.trim();
  return w ? w : null;
}

/** Jupiter takes the platform fee in the output token, so the fee applies only when the output is USDC or SOL
 *  (i.e. sells). Returns the fee token account if it exists. */
export async function feeAccountFor(_inputMint: string, outputMint: string): Promise<{ mint: string; account: string } | null> {
  const owner = feeWallet();
  if (!owner) return null;
  const mint = outputMint === USDC || outputMint === WSOL ? outputMint : null;
  if (!mint) return null;
  const account = ata(owner, mint);
  return (await accountExists(account)) ? { mint, account } : null;
}

export async function allowedMints(): Promise<Map<string, { id: string; symbol: string; price: number; image: string }>> {
  const u = await getUniverse();
  const m = new Map<string, { id: string; symbol: string; price: number; image: string }>();
  for (const a of u) if (a.mint) m.set(a.mint, { id: a.id, symbol: a.symbol, price: a.price, image: a.image });
  const sol = u.find((a) => a.id === "solana");
  m.set(WSOL, { id: "solana", symbol: "SOL", price: sol?.price ?? 0, image: sol?.image ?? "" });
  m.set(USDC, { id: "usd-coin", symbol: "USDC", price: 1, image: "" });
  return m;
}

export type QuoteResponse = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  slippageBps: number;
  priceImpactPct: string;
  platformFee: { amount: string; feeBps: number } | null;
  routePlan: { swapInfo: { label?: string } }[];
  [k: string]: unknown;
};

export async function quote(inputMint: string, outputMint: string, amount: string) {
  const mints = await allowedMints();
  const inp = mints.get(inputMint);
  const out = mints.get(outputMint);
  if (!inp || !out) throw new RealError("unsupported_token");
  if (inputMint === outputMint) throw new RealError("same_token");
  if (![inputMint, outputMint].some((m) => m === USDC || m === WSOL)) throw new RealError("pair_must_include_sol_or_usdc");
  if (!/^\d{1,30}$/.test(amount) || BigInt(amount) <= 0n) throw new RealError("bad_amount");

  const [inDec, outDec] = await Promise.all([decimals(inputMint), decimals(outputMint)]);
  const usd = (Number(amount) / 10 ** inDec) * inp.price;
  if (usd > MAX_USD * 1.01) throw new RealError("over_beta_cap");

  const fee = await feeAccountFor(inputMint, outputMint);
  const url = new URL(BASE() + "/quote");
  url.searchParams.set("inputMint", inputMint);
  url.searchParams.set("outputMint", outputMint);
  url.searchParams.set("amount", amount);
  url.searchParams.set("slippageBps", String(SLIPPAGE_BPS));
  url.searchParams.set("restrictIntermediateTokens", "true");
  if (fee && FEE_BPS > 0) url.searchParams.set("platformFeeBps", String(FEE_BPS));
  const r = await fetch(url, { headers: HEADERS(), cache: "no-store" });
  const q = (await r.json()) as QuoteResponse & { error?: string };
  if (!r.ok || q.error) throw new RealError(q.error || `jupiter_${r.status}`);

  return {
    quote: q,
    display: {
      inSymbol: inp.symbol,
      outSymbol: out.symbol,
      inDecimals: inDec,
      outDecimals: outDec,
      inAmount: Number(q.inAmount) / 10 ** inDec,
      outAmount: Number(q.outAmount) / 10 ** outDec,
      minOut: Number(q.otherAmountThreshold) / 10 ** outDec,
      priceImpactPct: Number(q.priceImpactPct) * 100,
      usd,
      feeBps: q.platformFee?.feeBps ?? 0,
      feeUsd: q.platformFee?.feeBps ? (usd * q.platformFee.feeBps) / 10_000 : 0,
      feeSymbol: fee ? (fee.mint === USDC ? "USDC" : "SOL") : null,
      route: q.routePlan.map((p) => p.swapInfo.label).filter(Boolean).join(" → "),
      slippageBps: q.slippageBps,
    },
  };
}

export async function swapTransaction(q: QuoteResponse, userPublicKey: string) {
  // Re-check the quote's tokens and recompute the fee account server-side (never trust the client)
  const mints = await allowedMints();
  if (!mints.get(q.inputMint) || !mints.get(q.outputMint)) throw new RealError("unsupported_token");
  const fee = await feeAccountFor(q.inputMint, q.outputMint);
  if (q.platformFee?.feeBps && (!fee || q.platformFee.feeBps !== FEE_BPS)) throw new RealError("fee_mismatch");
  const body: Record<string, unknown> = {
    quoteResponse: q,
    userPublicKey,
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: "high" } },
  };
  if (fee && q.platformFee?.feeBps) body.feeAccount = fee.account;
  const r = await fetch(BASE() + "/swap", {
    method: "POST",
    headers: { ...HEADERS(), "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const j = (await r.json()) as { swapTransaction?: string; lastValidBlockHeight?: number; error?: string };
  if (!r.ok || !j.swapTransaction) throw new RealError(j.error || `jupiter_${r.status}`);
  // Simulate before the user signs, so a failing swap never reaches Phantom
  const sim = await simulate(j.swapTransaction);
  if (sim.err) throw new RealError(sim.insufficient ? "insufficient_funds" : "simulation_failed");
  return { swapTransaction: j.swapTransaction, lastValidBlockHeight: j.lastValidBlockHeight, units: sim.units };
}

export async function simulate(txB64: string) {
  const r = await rpc<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>("simulateTransaction", [
    txB64,
    { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "processed" },
  ]);
  const logs = r.value.logs ?? [];
  const insufficient = logs.some((l) => /insufficient (funds|lamports)/i.test(l)) || JSON.stringify(r.value.err ?? "").includes("InsufficientFunds");
  if (r.value.err) console.error("swap simulation failed", JSON.stringify(r.value.err), logs.slice(-6));
  return { err: r.value.err, logs, units: r.value.unitsConsumed, insufficient };
}
