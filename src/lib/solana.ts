import "server-only";
import { PublicKey } from "@solana/web3.js";

export const WSOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022_PROGRAM = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b8hvZbsiqW5xWNTLiJRtjdeqZ1hE");

const RPC = () => process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

export async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const r = await fetch(RPC(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  const j = await r.json();
  if (j.error) throw new Error(`RPC ${method}: ${j.error.message}`);
  return j.result as T;
}

export function isPubkey(s: unknown): s is string {
  if (typeof s !== "string" || s.length < 32 || s.length > 44) return false;
  try {
    new PublicKey(s);
    return true;
  } catch {
    return false;
  }
}

export function ata(owner: string, mint: string, tokenProgram = TOKEN_PROGRAM): string {
  return PublicKey.findProgramAddressSync(
    [new PublicKey(owner).toBuffer(), tokenProgram.toBuffer(), new PublicKey(mint).toBuffer()],
    ATA_PROGRAM
  )[0].toBase58();
}

const g = globalThis as unknown as { __dec?: Map<string, number>; __acct?: Map<string, { t: number; v: boolean }> };
const decCache = (g.__dec ??= new Map([[WSOL, 9], [USDC, 6]]));
const acctCache = (g.__acct ??= new Map());

export async function decimals(mint: string): Promise<number> {
  const c = decCache.get(mint);
  if (c != null) return c;
  const r = await rpc<{ value: { decimals: number } }>("getTokenSupply", [mint]);
  decCache.set(mint, r.value.decimals);
  return r.value.decimals;
}

/** Whether an account exists (cached 10 min when it does, 30 s when it doesn't). */
export async function accountExists(address: string): Promise<boolean> {
  const c = acctCache.get(address);
  if (c && Date.now() - c.t < (c.v ? 600_000 : 30_000)) return c.v;
  const r = await rpc<{ value: unknown | null }>("getAccountInfo", [address, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
  const v = !!r.value;
  acctCache.set(address, { t: Date.now(), v });
  return v;
}

export type WalletBalances = {
  sol: number;
  tokens: { mint: string; amount: string; decimals: number; uiAmount: number }[];
};

export async function walletBalances(owner: string): Promise<WalletBalances> {
  type Parsed = { value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number; uiAmount: number | null } } } } } }[] };
  const [bal, t1, t2] = await Promise.all([
    rpc<{ value: number }>("getBalance", [owner]),
    rpc<Parsed>("getTokenAccountsByOwner", [owner, { programId: TOKEN_PROGRAM.toBase58() }, { encoding: "jsonParsed" }]),
    rpc<Parsed>("getTokenAccountsByOwner", [owner, { programId: TOKEN_2022_PROGRAM.toBase58() }, { encoding: "jsonParsed" }]).catch(() => ({ value: [] }) as Parsed),
  ]);
  const map = new Map<string, { amount: bigint; decimals: number }>();
  for (const a of [...t1.value, ...t2.value]) {
    const i = a.account.data.parsed.info;
    const prev = map.get(i.mint);
    const amt = BigInt(i.tokenAmount.amount);
    map.set(i.mint, { amount: (prev?.amount ?? 0n) + amt, decimals: i.tokenAmount.decimals });
  }
  const tokens = [...map.entries()]
    .filter(([, v]) => v.amount > 0n)
    .map(([mint, v]) => ({ mint, amount: v.amount.toString(), decimals: v.decimals, uiAmount: Number(v.amount) / 10 ** v.decimals }));
  return { sol: bal.value / 1e9, tokens };
}
