import "server-only";
import { createHash, randomBytes } from "crypto";
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { ATA_PROGRAM, TOKEN_PROGRAM, USDC, WSOL, ata, rpc } from "./solana";
import { RealError, feeWallet, simulate, MAX_USD } from "./jup";
import { simplePrices } from "./market";

// Jupiter Perpetuals (JLP pool) — positions are opened with a market *request* that Jupiter keepers fill
// within seconds. We build the request ourselves so the Open Candle fee can ride in the same transaction.
export const PERPS_PROGRAM = new PublicKey("PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu");
const POOL = new PublicKey("5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq");
const EVENT_AUTHORITY = new PublicKey("37hJBDnntwqhGbK7L6M1bLyvccj4u55CCUiLPdYkiqBN");
const PERPETUALS = PublicKey.findProgramAddressSync([Buffer.from("perpetuals")], PERPS_PROGRAM)[0];

export const MARKETS = {
  SOL: { custody: "7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz", cgId: "solana" },
  ETH: { custody: "AQCGyheWPLeo6Qp9WpYS9m3Qj479t7R636N9ey1rEjEn", cgId: "ethereum" },
  BTC: { custody: "5Pv3gM9JrFFH883SWAhvJC9RPYmo8UNxuFtv5bMMALkm", cgId: "bitcoin" },
} as const;
export type PerpMarket = keyof typeof MARKETS;
const USDC_CUSTODY = "G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa";

export const FUTURES_FEE_BPS_OF_MARGIN = Number(process.env.FUTURES_FEE_BPS || 100); // 1% of margin
export const MIN_MARGIN = 10;
export const MAX_LEVERAGE = 20;
const SLIPPAGE = 0.02;

const disc = (name: string) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const usd6 = (x: number) => BigInt(Math.round(x * 1e6));
const optU64 = (n: bigint | null) => (n == null ? Buffer.from([0]) : Buffer.concat([Buffer.from([1]), u64(n)]));

const g = globalThis as unknown as { __custodyMint?: Map<string, string> };
const custodyMints = (g.__custodyMint ??= new Map());

/** Read each custody's mint straight from chain (Custody: 8 disc + pool 32 + mint 32). */
async function custodyMint(custody: string): Promise<string> {
  const c = custodyMints.get(custody);
  if (c) return c;
  const r = await rpc<{ value: { data: [string, string] } | null }>("getAccountInfo", [custody, { encoding: "base64", dataSlice: { offset: 40, length: 32 } }]);
  if (!r.value) throw new RealError("perps_unavailable");
  const mint = new PublicKey(Buffer.from(r.value.data[0], "base64")).toBase58();
  custodyMints.set(custody, mint);
  return mint;
}

export function positionPda(owner: string, custody: string, collateralCustody: string, side: "long" | "short") {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), new PublicKey(owner).toBuffer(), POOL.toBuffer(), new PublicKey(custody).toBuffer(), new PublicKey(collateralCustody).toBuffer(), Buffer.from([side === "long" ? 1 : 2])],
    PERPS_PROGRAM
  )[0];
}

function requestPda(position: PublicKey, kind: "increase" | "decrease") {
  const counter = BigInt("0x" + randomBytes(6).toString("hex"));
  const pda = PublicKey.findProgramAddressSync(
    [Buffer.from("position_request"), position.toBuffer(), u64(counter), Buffer.from([kind === "increase" ? 1 : 2])],
    PERPS_PROGRAM
  )[0];
  return { pda, counter };
}

const k = (pubkey: PublicKey | string, isWritable = false, isSigner = false) => ({ pubkey: typeof pubkey === "string" ? new PublicKey(pubkey) : pubkey, isWritable, isSigner });

function createAtaIdem(payer: PublicKey, owner: PublicKey, mint: string) {
  return new TransactionInstruction({
    programId: ATA_PROGRAM,
    keys: [k(payer, true, true), k(ata(owner.toBase58(), mint), true), k(owner), k(mint), k(SystemProgram.programId), k(TOKEN_PROGRAM)],
    data: Buffer.from([1]),
  });
}
const syncNative = (acct: string) => new TransactionInstruction({ programId: TOKEN_PROGRAM, keys: [k(acct, true)], data: Buffer.from([17]) });
const closeAcct = (acct: string, owner: PublicKey) =>
  new TransactionInstruction({ programId: TOKEN_PROGRAM, keys: [k(acct, true), k(owner, true), k(owner, false, true)], data: Buffer.from([9]) });
export function transferChecked(src: string, mint: string, dst: string, owner: PublicKey, amount: bigint, dec: number) {
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    keys: [k(src, true), k(mint), k(dst, true), k(owner, false, true)],
    data: Buffer.concat([Buffer.from([12]), u64(amount), Buffer.from([dec])]),
  });
}

async function prices() {
  const p = await simplePrices(["solana", "ethereum", "bitcoin"]);
  if (!p.solana || !p.ethereum || !p.bitcoin) throw new RealError("price_unavailable");
  return p;
}

async function jupMinOut(inputMint: string, outputMint: string, amount: bigint): Promise<bigint> {
  const base = process.env.JUPITER_API_KEY ? "https://api.jup.ag/swap/v1" : "https://lite-api.jup.ag/swap/v1";
  const r = await fetch(`${base}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=100&restrictIntermediateTokens=true`, {
    headers: process.env.JUPITER_API_KEY ? { "x-api-key": process.env.JUPITER_API_KEY } : {},
    cache: "no-store",
  });
  const j = await r.json();
  if (!r.ok || !j.otherAmountThreshold) throw new RealError("no_route");
  return BigInt(j.otherAmountThreshold);
}

export async function buildTx(payer: PublicKey, ixs: TransactionInstruction[]) {
  const { value } = await rpc<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const compile = (units: number) =>
    new VersionedTransaction(
      new TransactionMessage({
        payerKey: payer,
        recentBlockhash: value.blockhash,
        instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 200_000 }), ...ixs],
      }).compileToV0Message()
    );
  const first = Buffer.from(compile(600_000).serialize()).toString("base64");
  const sim = await simulate(first);
  if (sim.err) throw new RealError(sim.insufficient ? "insufficient_funds" : "simulation_failed", { err: sim.err, logs: sim.logs.slice(-8) });
  const units = Math.min(1_400_000, Math.ceil((sim.units || 300_000) * 1.25) + 20_000);
  return Buffer.from(compile(units).serialize()).toString("base64");
}

export type OpenParams = { wallet: string; market: PerpMarket; side: "long" | "short"; marginUsd: number; leverage: number; pay: "USDC" | "SOL" };

export async function openPosition(p: OpenParams) {
  const m = MARKETS[p.market];
  if (!m) throw new RealError("bad_market");
  if (p.side !== "long" && p.side !== "short") throw new RealError("bad_side");
  if (!(p.marginUsd >= MIN_MARGIN)) throw new RealError("under_min");
  if (p.marginUsd > MAX_USD * 1.0001) throw new RealError("over_beta_cap");
  if (!(p.leverage >= 1.1 && p.leverage <= MAX_LEVERAGE)) throw new RealError("bad_leverage");
  const fw = feeWallet();
  if (!fw) throw new RealError("real_unavailable");

  const owner = new PublicKey(p.wallet);
  const px = await prices();
  const mark = px[m.cgId];
  const collateralCustody = p.side === "long" ? m.custody : USDC_CUSTODY;
  const collateralMint = await custodyMint(collateralCustody);
  const inputMint = p.pay === "SOL" ? WSOL : USDC;
  const inputPrice = p.pay === "SOL" ? px.solana : 1;
  const inputDec = p.pay === "SOL" ? 9 : 6;
  const toAtomic = (u: number) => BigInt(Math.floor((u / inputPrice) * 10 ** inputDec));
  const collateralAtomic = toAtomic(p.marginUsd);
  const feeUsd = (p.marginUsd * FUTURES_FEE_BPS_OF_MARGIN) / 10_000;
  const feeAtomic = toAtomic(feeUsd);
  const sizeUsd = p.marginUsd * p.leverage;
  const minOut = inputMint === collateralMint ? null : await jupMinOut(inputMint, collateralMint, collateralAtomic);

  const position = positionPda(p.wallet, m.custody, collateralCustody, p.side);
  const { pda: positionRequest, counter } = requestPda(position, "increase");
  const fundingAccount = ata(p.wallet, inputMint);
  const priceSlippage = usd6(p.side === "long" ? mark * (1 + SLIPPAGE) : mark * (1 - SLIPPAGE));

  const ixs: TransactionInstruction[] = [];
  // Open Candle fee: 1% of margin, paid in the same token, same transaction
  if (p.pay === "SOL") ixs.push(SystemProgram.transfer({ fromPubkey: owner, toPubkey: new PublicKey(fw), lamports: feeAtomic }));
  else ixs.push(transferChecked(fundingAccount, USDC, ata(fw, USDC), owner, feeAtomic, 6));

  if (p.pay === "SOL") {
    ixs.push(createAtaIdem(owner, owner, WSOL));
    ixs.push(SystemProgram.transfer({ fromPubkey: owner, toPubkey: new PublicKey(fundingAccount), lamports: collateralAtomic }));
    ixs.push(syncNative(fundingAccount));
  }
  ixs.push(
    new TransactionInstruction({
      programId: PERPS_PROGRAM,
      keys: [
        k(owner, true, true), k(fundingAccount, true), k(PERPETUALS), k(POOL), k(position, true), k(positionRequest, true),
        k(ata(positionRequest.toBase58(), inputMint), true), k(m.custody), k(collateralCustody), k(inputMint),
        k(PERPS_PROGRAM) /* referral: none */, k(TOKEN_PROGRAM), k(ATA_PROGRAM), k(SystemProgram.programId), k(EVENT_AUTHORITY), k(PERPS_PROGRAM),
      ],
      data: Buffer.concat([
        disc("create_increase_position_market_request"),
        u64(usd6(sizeUsd)), u64(collateralAtomic), Buffer.from([p.side === "long" ? 1 : 2]), u64(priceSlippage), optU64(minOut), u64(counter),
      ]),
    })
  );
  if (p.pay === "SOL") ixs.push(closeAcct(fundingAccount, owner));

  const transaction = await buildTx(owner, ixs);
  const liq = p.side === "long" ? mark * (1 - 1 / p.leverage + 0.01) : mark * (1 + 1 / p.leverage - 0.01);
  return {
    transaction,
    position: position.toBase58(),
    display: { market: p.market, side: p.side, marginUsd: p.marginUsd, sizeUsd, leverage: p.leverage, mark, liqEstimate: liq, feeUsd, pay: p.pay },
  };
}

export type LivePosition = {
  address: string; market: PerpMarket; side: "long" | "short"; entry: number; mark: number;
  sizeUsd: number; collateralUsd: number; pnlUsd: number; pnlPct: number; liqEstimate: number; openedAt: number;
};

function decodePosition(b: Buffer) {
  return {
    owner: new PublicKey(b.subarray(8, 40)).toBase58(),
    custody: new PublicKey(b.subarray(72, 104)).toBase58(),
    collateralCustody: new PublicKey(b.subarray(104, 136)).toBase58(),
    openTime: Number(b.readBigInt64LE(136)),
    side: b[152] === 1 ? "long" : "short",
    price: Number(b.readBigUInt64LE(153)) / 1e6,
    sizeUsd: Number(b.readBigUInt64LE(161)) / 1e6,
    collateralUsd: Number(b.readBigUInt64LE(169)) / 1e6,
  } as const;
}

export async function positions(wallet: string): Promise<LivePosition[]> {
  const list: { market: PerpMarket; side: "long" | "short"; addr: string }[] = [];
  for (const [market, m] of Object.entries(MARKETS) as [PerpMarket, (typeof MARKETS)[PerpMarket]][]) {
    list.push({ market, side: "long", addr: positionPda(wallet, m.custody, m.custody, "long").toBase58() });
    list.push({ market, side: "short", addr: positionPda(wallet, m.custody, USDC_CUSTODY, "short").toBase58() });
  }
  const [r, px] = await Promise.all([
    rpc<{ value: ({ data: [string, string] } | null)[] }>("getMultipleAccounts", [list.map((x) => x.addr), { encoding: "base64" }]),
    prices(),
  ]);
  const out: LivePosition[] = [];
  r.value.forEach((acc, i) => {
    if (!acc) return;
    const d = decodePosition(Buffer.from(acc.data[0], "base64"));
    if (d.owner !== wallet || d.sizeUsd <= 0) return;
    const { market, side, addr } = list[i];
    const mark = px[MARKETS[market].cgId];
    const move = (mark - d.price) / d.price;
    const pnlUsd = d.sizeUsd * (side === "long" ? move : -move);
    const lev = d.sizeUsd / Math.max(d.collateralUsd, 1e-9);
    out.push({
      address: addr, market, side, entry: d.price, mark, sizeUsd: d.sizeUsd, collateralUsd: d.collateralUsd,
      pnlUsd, pnlPct: (pnlUsd / Math.max(d.collateralUsd, 1e-9)) * 100,
      liqEstimate: side === "long" ? d.price * (1 - 1 / lev + 0.01) : d.price * (1 + 1 / lev - 0.01),
      openedAt: d.openTime * 1000,
    });
  });
  return out;
}

type CloseVariant = { mint: string; minOut: "est" | "none"; unwrap: boolean };
// Preferred first: SOL payout. Fallbacks keep the close working if the program rejects an argument.
const CLOSE_VARIANTS: CloseVariant[] = [
  { mint: WSOL, minOut: "est", unwrap: true },
  { mint: WSOL, minOut: "none", unwrap: true },
  { mint: WSOL, minOut: "none", unwrap: false },
  { mint: USDC, minOut: "none", unwrap: false },
];

/** Close the whole position; proceeds come back as native SOL where the program allows it. No Open Candle fee on close. */
export async function closePosition(wallet: string, address: string, diag = false) {
  const r = await rpc<{ value: { data: [string, string]; owner: string } | null }>("getAccountInfo", [address, { encoding: "base64" }]);
  if (!r.value || r.value.owner !== PERPS_PROGRAM.toBase58()) throw new RealError("position_not_found");
  const d = decodePosition(Buffer.from(r.value.data[0], "base64"));
  if (d.owner !== wallet) throw new RealError("not_your_position");
  if (d.sizeUsd <= 0) throw new RealError("position_closed");
  const market = (Object.keys(MARKETS) as PerpMarket[]).find((m) => MARKETS[m].custody === d.custody);
  if (!market) throw new RealError("bad_market");
  const px = await prices();
  const mark = px[MARKETS[market].cgId];
  const owner = new PublicKey(wallet);
  const position = new PublicKey(address);
  const priceSlippage = usd6(d.side === "long" ? mark * (1 - SLIPPAGE * 1.5) : mark * (1 + SLIPPAGE * 1.5));
  const collateralMint = await custodyMint(d.collateralCustody);
  const move = (mark - d.price) / d.price;
  const estUsd = d.collateralUsd + d.sizeUsd * (d.side === "long" ? move : -move) - d.sizeUsd * 0.002;

  const report: unknown[] = [];
  for (const v of CLOSE_VARIANTS) {
    const swap = collateralMint !== v.mint;
    const minOut = swap && v.minOut === "est" && estUsd > 1
      ? BigInt(Math.floor(((estUsd * 0.85) / (v.mint === WSOL ? px.solana : 1)) * (v.mint === WSOL ? 1e9 : 1e6)))
      : null;
    if (v.minOut === "est" && minOut == null) continue;
    const { pda: positionRequest, counter } = requestPda(position, "decrease");
    const receiving = ata(wallet, v.mint);
    const ixs: TransactionInstruction[] = [
      new TransactionInstruction({
        programId: PERPS_PROGRAM,
        keys: [
          k(owner, true, true), k(receiving, true), k(PERPETUALS), k(POOL), k(position), k(positionRequest, true),
          k(ata(positionRequest.toBase58(), v.mint), true), k(d.custody), k(d.collateralCustody), k(v.mint),
          k(PERPS_PROGRAM), k(TOKEN_PROGRAM), k(ATA_PROGRAM), k(SystemProgram.programId), k(EVENT_AUTHORITY), k(PERPS_PROGRAM),
        ],
        data: Buffer.concat([
          disc("create_decrease_position_market_request"),
          u64(0n), u64(0n), u64(priceSlippage), optU64(minOut), Buffer.from([1, 1]) /* entirePosition: Some(true) */, u64(counter),
        ]),
      }),
    ];
    if (v.mint === WSOL && v.unwrap) ixs.push(closeAcct(receiving, owner));
    try {
      const transaction = await buildTx(owner, ixs);
      if (!diag) return { transaction, payout: v.mint === WSOL ? "SOL" : "USDC" };
      report.push({ ...v, minOut: minOut?.toString() ?? null, ok: true });
    } catch (e) {
      const det = e instanceof RealError ? e.detail : String(e);
      report.push({ ...v, minOut: minOut?.toString() ?? null, ok: false, detail: det });
      if (!diag && e instanceof RealError && e.message === "insufficient_funds") throw e;
    }
  }
  if (diag) return { report, collateralMint, estUsd };
  throw new RealError("simulation_failed", report);
}
