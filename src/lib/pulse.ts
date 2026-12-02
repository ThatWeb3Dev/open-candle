import "server-only";
import { cg } from "./cg";
import { getUniverse, topPool } from "./market";

/* ---------- Global market ---------- */
export async function globalMarket() {
  const r = await cg<{
    data: {
      total_market_cap: Record<string, number>;
      total_volume: Record<string, number>;
      market_cap_percentage: Record<string, number>;
      market_cap_change_percentage_24h_usd: number;
      active_cryptocurrencies: number;
      updated_at: number;
    };
  }>("/global", 60_000);
  const d = r.data;
  return {
    totalMarketCap: d.total_market_cap.usd,
    totalVolume: d.total_volume.usd,
    change24h: d.market_cap_change_percentage_24h_usd,
    btcDominance: d.market_cap_percentage.btc,
    solDominance: d.market_cap_percentage.sol ?? null,
    coins: d.active_cryptocurrencies,
    updatedAt: d.updated_at * 1000,
  };
}

/* ---------- Fear & Greed (transparent model built only from CoinGecko data) ---------- */
type M = { id: string; price_change_percentage_24h_in_currency: number | null; price_change_percentage_7d_in_currency: number | null; total_volume: number; market_cap: number };
const clamp = (x: number) => Math.max(0, Math.min(100, x));

export async function fearGreed() {
  const [top, g, sol] = await Promise.all([
    cg<M[]>("/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&price_change_percentage=24h,7d", 60_000),
    globalMarket(),
    getUniverse(),
  ]);
  const btc = top.find((c) => c.id === "bitcoin");
  const valid = top.filter((c) => c.price_change_percentage_24h_in_currency != null);
  const breadth = (valid.filter((c) => c.price_change_percentage_24h_in_currency! > 0).length / Math.max(1, valid.length)) * 100;
  const solValid = sol.filter((a) => a.change7d != null);
  const solBreadth = (solValid.filter((a) => a.change7d! > 0).length / Math.max(1, solValid.length)) * 100;
  const components = [
    { key: "btc_momentum", label: "BTC 7d momentum", input: btc?.price_change_percentage_7d_in_currency ?? 0, score: clamp(50 + (btc?.price_change_percentage_7d_in_currency ?? 0) * 3), formula: "50 + 3 × BTC 7d %" },
    { key: "mcap_24h", label: "Total market cap 24h", input: g.change24h, score: clamp(50 + g.change24h * 8), formula: "50 + 8 × market cap 24h %" },
    { key: "breadth", label: "Top-100 breadth (24h)", input: breadth, score: clamp(breadth), formula: "% of top 100 coins up in 24h" },
    { key: "sol_breadth", label: "Solana breadth (7d)", input: solBreadth, score: clamp(solBreadth), formula: "% of Solana assets up over 7d" },
  ];
  const value = Math.round(components.reduce((s, c) => s + c.score, 0) / components.length);
  const label = value < 25 ? "extreme_fear" : value < 45 ? "fear" : value <= 55 ? "neutral" : value <= 75 ? "greed" : "extreme_greed";
  return { value, label, components };
}

/* ---------- Staking APY ---------- */
async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const url = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result as T;
}

const g = globalThis as unknown as { __native?: { t: number; v: NativeApy } };
type NativeApy = { apr: number; apy: number; stakedRatio: number; validatorInflation: number; epoch: number };

/** Native SOL staking yield from Solana mainnet: validator inflation / share of supply staked. */
export async function nativeStakingApy(): Promise<NativeApy | null> {
  if (g.__native && Date.now() - g.__native.t < 6 * 3600_000) return g.__native.v;
  try {
    const [infl, supply, votes, epoch] = await Promise.all([
      rpc<{ validator: number; epoch: number }>("getInflationRate"),
      rpc<{ value: { total: number } }>("getSupply", [{ excludeNonCirculatingAccountsList: true }]),
      rpc<{ current: { activatedStake: number }[]; delinquent: { activatedStake: number }[] }>("getVoteAccounts"),
      rpc<{ slotsInEpoch: number }>("getEpochInfo"),
    ]);
    const staked = [...votes.current, ...votes.delinquent].reduce((s, v) => s + v.activatedStake, 0);
    const stakedRatio = staked / supply.value.total;
    const apr = infl.validator / stakedRatio;
    const epochsPerYear = (365.25 * 86400) / (epoch.slotsInEpoch * 0.4);
    const apy = Math.pow(1 + apr / epochsPerYear, epochsPerYear) - 1;
    const v = { apr: apr * 100, apy: apy * 100, stakedRatio: stakedRatio * 100, validatorInflation: infl.validator * 100, epoch: infl.epoch };
    g.__native = { t: Date.now(), v };
    return v;
  } catch {
    return g.__native?.v ?? null;
  }
}

const LSTS = [
  { id: "jupiter-staked-sol", symbol: "JupSOL", name: "Jupiter Staked SOL" },
  { id: "jito-staked-sol", symbol: "JitoSOL", name: "Jito Staked SOL" },
  { id: "msol", symbol: "mSOL", name: "Marinade Staked SOL" },
];

/** LST yield implied by the LST/SOL exchange-rate growth over 30 days (CoinGecko daily prices). */
export async function lstApys() {
  const sol = await cg<{ prices: [number, number][] }>("/coins/solana/market_chart?vs_currency=usd&days=30&interval=daily", 3600_000);
  const out = [];
  for (const l of LSTS) {
    try {
      const r = await cg<{ prices: [number, number][] }>(`/coins/${l.id}/market_chart?vs_currency=usd&days=30&interval=daily`, 3600_000);
      const ratio = (i: number) => r.prices[i][1] / sol.prices[i][1];
      const n = Math.min(r.prices.length, sol.prices.length);
      // average 3 points at each end to damp timestamp noise between two price feeds
      const avg = (idx: number[]) => idx.reduce((s, i) => s + ratio(i), 0) / idx.length;
      const start = avg([0, 1, 2]);
      const end = avg([n - 3, n - 2, n - 1]);
      const days = (r.prices[n - 2][0] - r.prices[1][0]) / 86400_000;
      const apy = (Math.pow(end / start, 365 / days) - 1) * 100;
      out.push({ ...l, ratio: end, apy: Number.isFinite(apy) ? apy : null });
    } catch {
      out.push({ ...l, ratio: null, apy: null });
    }
  }
  return out;
}

/* ---------- Whale flow on Solana DEXes ---------- */
type Trade = {
  attributes: {
    tx_hash: string;
    tx_from_address: string;
    kind: "buy" | "sell";
    volume_in_usd: string;
    block_timestamp: string;
    price_from_in_usd: string;
    price_to_in_usd: string;
  };
};

export async function whaleFlow(minUsd = 10_000) {
  const u = await getUniverse();
  const picks = u.filter((a) => a.mint).sort((a, b) => b.volume24h - a.volume24h).slice(0, 10);
  const tokens = await Promise.all(
    picks.map(async (a) => {
      try {
        const pool = await topPool(a.id);
        if (!pool) return null;
        const r = await cg<{ data: Trade[] }>(
          `/onchain/networks/solana/pools/${pool.address}/trades?trade_volume_in_usd_greater_than=${minUsd}`,
          120_000
        );
        let buys = 0, sells = 0;
        const trades = r.data.map((t) => {
          const v = Number(t.attributes.volume_in_usd);
          if (t.attributes.kind === "buy") buys += v;
          else sells += v;
          return {
            symbol: a.symbol, kind: t.attributes.kind, usd: v, wallet: t.attributes.tx_from_address,
            tx: t.attributes.tx_hash, at: new Date(t.attributes.block_timestamp).getTime(), pool: pool.name,
          };
        });
        return { id: a.id, symbol: a.symbol, image: a.image, pool: pool.name, buys, sells, net: buys - sells, count: trades.length, trades };
      } catch {
        return null;
      }
    })
  );
  const ok = tokens.filter((x): x is NonNullable<typeof x> => !!x);
  const feed = ok.flatMap((t) => t.trades).sort((a, b) => b.at - a.at).slice(0, 40);
  return { minUsd, tokens: ok.map(({ trades: _t, ...rest }) => rest).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)), feed };
}

/* ---------- Perp funding + modeled liquidation map ---------- */
type Deriv = { market: string; symbol: string; index_id: string; price: string; contract_type: string; funding_rate: number; open_interest: number | null; volume_24h: number; index: number | null };

export async function perpsFor(index: string) {
  const all = await cg<Deriv[]>("/derivatives?include_tickers=unexpired", 300_000);
  return all
    .filter((d) => d.index_id?.toUpperCase() === index.toUpperCase() && d.contract_type === "perpetual" && d.open_interest)
    .sort((a, b) => (b.open_interest ?? 0) - (a.open_interest ?? 0))
    .slice(0, 12)
    .map((d) => ({ market: d.market, symbol: d.symbol, price: Number(d.price), fundingRate: d.funding_rate, openInterest: d.open_interest ?? 0, volume24h: d.volume_24h }));
}

/** Liquidation map (MODEL, not exchange-reported): open interest is assumed to have been opened
 *  evenly over the last 24h of hourly prices, split 50/50 long/short across leverage tiers. */
export async function liquidationMap(coinId = "solana", index = "SOL") {
  const [perps, chart] = await Promise.all([
    perpsFor(index),
    cg<{ prices: [number, number][] }>(`/coins/${coinId}/market_chart?vs_currency=usd&days=1`, 120_000),
  ]);
  const oi = perps.reduce((s, p) => s + p.openInterest, 0);
  const price = chart.prices[chart.prices.length - 1][1];
  const hourly = chart.prices.filter((_, i) => i % 12 === 0).map((p) => p[1]);
  const tiers = [
    { lev: 5, w: 0.25 }, { lev: 10, w: 0.3 }, { lev: 25, w: 0.25 }, { lev: 50, w: 0.12 }, { lev: 100, w: 0.08 },
  ];
  const mmr = 0.005;
  const step = 0.005; // 0.5% buckets
  const span = 0.15; // +/-15%
  const n = Math.round((2 * span) / step);
  const buckets = Array.from({ length: n }, (_, i) => {
    const lo = price * (1 - span + i * step);
    return { lo, hi: lo + price * step, longs: 0, shorts: 0 };
  });
  const perEntry = oi / Math.max(1, hourly.length) / 2;
  for (const entry of hourly) {
    for (const t of tiers) {
      const longLiq = entry * (1 - 1 / t.lev + mmr);
      const shortLiq = entry * (1 + 1 / t.lev - mmr);
      for (const [liq, key] of [[longLiq, "longs"], [shortLiq, "shorts"]] as const) {
        const i = Math.floor((liq / price - (1 - span)) / step);
        if (i >= 0 && i < n) buckets[i][key] += perEntry * t.w;
      }
    }
  }
  const avgFunding = perps.length ? perps.reduce((s, p) => s + p.fundingRate * p.openInterest, 0) / Math.max(1, oi) : null;
  return { coinId, price, openInterest: oi, avgFunding, perps, buckets, tiers };
}
