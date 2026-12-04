import "server-only";
import { cg } from "./cg";

export type Asset = {
  id: string;
  symbol: string;
  name: string;
  image: string;
  price: number;
  change1h: number | null;
  change24h: number | null;
  change7d: number | null;
  volume24h: number;
  marketCap: number;
  rank: number | null;
  sparkline: number[];
  mint: string | null;
  perp: boolean;
  updatedAt: string;
};

type CgMarket = {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number | null;
  total_volume: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  last_updated: string;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  sparkline_in_7d?: { price: number[] };
};

const STABLE = /^(usdc|usdt|pyusd|usds|usde|susde|dai|fdusd|usdg|usdy|ausd|eurc|usd1|usdh|uxd|usdstar|ousg|buidl)$/i;
const WSOL = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** Solana mint address for each coin id (from /coins/list?include_platform=true, cached 12h). */
export async function mintMap(): Promise<Map<string, string>> {
  const list = await cg<{ id: string; platforms: Record<string, string> }[]>(
    "/coins/list?include_platform=true",
    12 * 3600_000
  );
  const m = new Map<string, string>();
  for (const c of list) if (c.platforms?.solana) m.set(c.id, c.platforms.solana);
  m.set("solana", WSOL);
  return m;
}

/** The tradable universe: up to 100 Solana-ecosystem assets by market cap, stablecoins excluded. */
export async function getUniverse(): Promise<Asset[]> {
  const pages = await Promise.all(
    [1, 2].map((page) =>
      cg<CgMarket[]>(
        `/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=100&page=${page}&sparkline=true&price_change_percentage=1h,24h,7d`,
        30_000
      )
    )
  );
  let mints = new Map<string, string>();
  try {
    mints = await mintMap();
  } catch {
    /* mint map is optional */
  }
  const rows = pages
    .flat()
    .filter((c) => c.current_price && c.current_price > 0 && (c.total_volume ?? 0) > 50_000)
    // stablecoins are excluded, except USDC which users trade against SOL
    .filter((c) => c.id === "usd-coin" || (!STABLE.test(c.symbol) && !(c.current_price! > 0.97 && c.current_price! < 1.03 && /usd|eur/i.test(c.symbol))));
  const seen = new Set<string>();
  const out: Asset[] = [];
  for (const c of rows) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    out.push({
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      image: c.image,
      price: c.current_price!,
      change1h: c.price_change_percentage_1h_in_currency ?? null,
      change24h: c.price_change_percentage_24h_in_currency ?? null,
      change7d: c.price_change_percentage_7d_in_currency ?? null,
      volume24h: c.total_volume ?? 0,
      marketCap: c.market_cap ?? 0,
      rank: c.market_cap_rank,
      sparkline: (c.sparkline_in_7d?.price ?? []).filter((_, i, a) => i % 4 === 0 || i === a.length - 1),
      mint: c.id === "usd-coin" ? USDC_MINT : mints.get(c.id) ?? null,
      perp: false,
      updatedAt: c.last_updated,
    });
    if (out.length >= 100) break;
  }
  // Futures are offered on the 25 most liquid assets
  [...out]
    .filter((a) => a.id !== "usd-coin")
    .sort((a, b) => b.volume24h - a.volume24h)
    .slice(0, 25)
    .forEach((a) => (a.perp = true));
  return out;
}

export async function priceMap(): Promise<Map<string, Asset>> {
  const u = await getUniverse();
  return new Map(u.map((a) => [a.id, a]));
}

export async function getAsset(id: string): Promise<Asset | null> {
  return (await priceMap()).get(id) ?? null;
}

/** Simple price for ids outside / inside the universe; 15s cache. */
export async function simplePrices(ids: string[]): Promise<Record<string, number>> {
  if (!ids.length) return {};
  const sorted = [...new Set(ids)].sort();
  const r = await cg<Record<string, { usd: number }>>(
    `/simple/price?ids=${sorted.join(",")}&vs_currencies=usd`,
    15_000
  );
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(r)) if (v?.usd) out[k] = v.usd;
  return out;
}

export type Candle = { time: number; open: number; high: number; low: number; close: number };

/** Candles. "5m"/"15m" come from the token's deepest Solana DEX pool (CoinGecko onchain);
 *  "1d"/"7d"/"30d" from CoinGecko aggregated OHLC. */
export async function getCandles(id: string, tf: string): Promise<{ candles: Candle[]; source: string }> {
  if (tf === "5m" || tf === "15m") {
    try {
      const pool = await topPool(id);
      if (pool) {
        const agg = tf === "5m" ? 5 : 15;
        const r = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(
          `/onchain/networks/solana/pools/${pool.address}/ohlcv/minute?aggregate=${agg}&limit=200&currency=usd&token=${pool.mint}`,
          60_000
        );
        const candles = r.data.attributes.ohlcv_list
          .map(([t, o, h, l, c]) => ({ time: t, open: o, high: h, low: l, close: c }))
          .sort((a, b) => a.time - b.time);
        if (candles.length > 5) return { candles, source: `Solana DEX pool ${pool.name}` };
      }
    } catch {
      /* fall through to aggregated OHLC */
    }
  }
  if (tf === "5m" || tf === "15m") {
    // No Solana pool (e.g. BTC, ETH): build candles from CoinGecko's 5-minute price points
    try {
      const r = await cg<{ prices: [number, number][] }>(`/coins/${id}/market_chart?vs_currency=usd&days=1`, 60_000);
      const step = (tf === "5m" ? 5 : 15) * 60;
      const map = new Map<number, Candle>();
      for (const [ms, p] of r.prices) {
        const t = Math.floor(ms / 1000 / step) * step;
        const c = map.get(t);
        if (!c) map.set(t, { time: t, open: p, high: p, low: p, close: p });
        else { c.high = Math.max(c.high, p); c.low = Math.min(c.low, p); c.close = p; }
      }
      const candles = [...map.values()].sort((x, y) => x.time - y.time);
      // each bucket holds ~1 price point, so open each candle at the previous close
      for (let i = 1; i < candles.length; i++) {
        const c = candles[i];
        c.open = candles[i - 1].close;
        c.high = Math.max(c.high, c.open);
        c.low = Math.min(c.low, c.open);
      }
      if (candles.length > 5) return { candles, source: "CoinGecko market chart" };
    } catch {
      /* fall through */
    }
  }
  const days = tf === "7d" ? 7 : tf === "30d" ? 30 : 1;
  const r = await cg<number[][]>(`/coins/${id}/ohlc?vs_currency=usd&days=${days}`, 60_000);
  const candles = r.map(([t, o, h, l, c]) => ({ time: Math.floor(t / 1000), open: o, high: h, low: l, close: c }));
  return { candles, source: "CoinGecko aggregated OHLC" };
}

type PoolRow = {
  attributes: { address: string; name: string; reserve_in_usd: string; volume_usd?: { h24?: string } };
  relationships: { base_token: { data: { id: string } }; quote_token: { data: { id: string } } };
};

/** Deepest Solana pool where this token is the base token. */
export async function topPool(id: string): Promise<{ address: string; name: string; mint: string } | null> {
  const mint = (await mintMap()).get(id);
  if (!mint) return null;
  const r = await cg<{ data: PoolRow[] }>(`/onchain/networks/solana/tokens/${mint}/pools?page=1`, 3600_000);
  const pools = r.data
    .filter((p) => p.relationships.base_token.data.id === `solana_${mint}` || p.relationships.quote_token.data.id === `solana_${mint}`)
    .sort((a, b) => Number(b.attributes.reserve_in_usd) - Number(a.attributes.reserve_in_usd));
  const p = pools.find((p) => p.relationships.base_token.data.id === `solana_${mint}`) ?? pools[0];
  return p ? { address: p.attributes.address, name: p.attributes.name, mint } : null;
}

/** Price of a coin nearest a past timestamp (5-minute granularity within the last day). */
export async function priceAt(id: string, tsMs: number): Promise<number | null> {
  const r = await cg<{ prices: [number, number][] }>(`/coins/${id}/market_chart?vs_currency=usd&days=1`, 60_000);
  let best: [number, number] | null = null;
  for (const p of r.prices) if (!best || Math.abs(p[0] - tsMs) < Math.abs(best[0] - tsMs)) best = p;
  if (!best || Math.abs(best[0] - tsMs) > 10 * 60_000) return null;
  return best[1];
}
