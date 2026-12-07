# Open Candle

**Your first trade, without the fear.**

Open Candle is a demo trading platform for people who have never traded crypto. Many people never start because of sign-up forms, KYC, OTPs and the fear of losing real money. On Open Candle you pick a username and password and get $1,000 in demo money. You can then trade up to 100 Solana assets at live prices.

> Motto: more people ko crypto investing, crypto knowledge aur crypto assets se familiar karwana.

Live at **[opencandle.fun](https://opencandle.fun)** · Follow **[@UseOpenCandle](https://x.com/UseOpenCandle)** on X.

Built for the Superteam Earn **Long Tail** hackathon, CoinGecko **Trading & Financial Markets** track.

## Features

| | |
|---|---|
| **No-friction onboarding** | Username and password only, with no email and no OTP. Each account starts with $1,000 in demo money. |
| **Spot trading** | Up to 100 assets from CoinGecko's `solana-ecosystem` category, ranked by market cap. Stablecoins and illiquid tokens are excluded. |
| **Futures (paper perps)** | Isolated margin from 1× to 20× on the 25 most liquid assets. The liquidation price and the distance to it are shown before you place the order. |
| **5-minute predictions** | Pick higher or lower on SOL, JUP, BONK, WIF and more. A correct call pays 1.9×. Each round settles with the CoinGecko price at the 5-minute mark. |
| **Market pulse** | Total crypto market cap, BTC dominance, a Fear & Greed model, staking APY for SOL and liquid staking tokens (LSTs), whale flow on Solana DEXes, a 24h liquidation map and perp funding rates. |
| **Global leaderboard** | Top 20 traders by PnL, with the number of days since each trader's first order. |
| **14 languages** | English (default), हिन्दी, বাংলা, தமிழ், తెలుగు, मराठी, ગુજરાતી, Español, Français, Deutsch, Português, 中文, 日本語, 한국어. |
| **Real mode (beta)** | Connect Phantom and make real spot swaps on Solana through Jupiter. Each swap carries a 1% platform fee (shown in the order ticket), is signed in the user's own wallet, and is capped at $100 during the beta. Real futures (SOL, BTC, ETH perps on Jupiter, up to 20×, max $100 margin) and real predictions (Jupiter Forecast BTC Up/Down rounds, 5m and 15m, max $100) are live too. |
| **Vision page** | Why Open Candle exists: zero hurdles, your own language, freedom to fail, real money only when you are ready. |
| **Reset wallet** | One tap resets a demo account to $1,000 so users can fail, learn and start again. |
| **Light / dark mode** | Light by default, with a small toggle in the header. |

## Numbers you can trust

The track's focus is whether the numbers are correct and whether risk is visible. Here is how Open Candle handles that:

- **Every fill shows its price, fee and estimated impact before you confirm.** The client preview and the server use the same `src/lib/rules.ts`, so the two always match.
  - Spot fee: 0.10%
  - Perp fee: 0.05% of notional, charged on open and on close
  - Estimated price impact = 5 × (order notional ÷ 24h volume), capped at 3%
- **Liquidation price** = entry × (1 − 1/leverage + 0.5%) for longs and entry × (1 + 1/leverage − 0.5%) for shorts. It appears in the order ticket and on every open position, together with the distance to it in %.
- **Spot PnL is net of fees.** The average cost of a holding includes the fee paid.
- **Equity is marked to live CoinGecko prices** for the portfolio and the leaderboard: cash + spot value + perp margin + unrealized PnL + open prediction stakes.
- **Modeled data is labeled "MODEL", and the formula is shown in the UI.** This applies to two items:
  - The Fear & Greed index: four transparent components, all computed from CoinGecko data.
  - The liquidation map: CoinGecko perp open interest spread over the last 24h of prices and standard leverage tiers. It is not exchange-reported data.
- **"Open Candle liquidations" are real events** on demo positions, checked against live prices.

Known limitations: liquidations and prediction rounds are settled when the server next handles a request (any visitor triggers this for every user). A short wick between two checks can be missed. Funding payments are not charged on demo perps.

## How CoinGecko API is used

All calls are made server-side (`src/lib/cg.ts`). The key never reaches the browser. Responses are cached in memory and in-flight requests are shared, which keeps usage well inside the Analyst plan's rate limit.

| Feature | Endpoint |
|---|---|
| Tradable universe, prices, 1h/24h/7d change, sparklines | `/coins/markets?category=solana-ecosystem` |
| Solana mint address for each coin | `/coins/list?include_platform=true` |
| 1D / 1W / 1M candles | `/coins/{id}/ohlc` |
| 5m / 15m candles from the deepest Solana pool | `/onchain/networks/solana/tokens/{mint}/pools` → `/onchain/networks/solana/pools/{pool}/ohlcv/minute` |
| Whale flow (swaps of $10k or more) | `/onchain/networks/solana/pools/{pool}/trades?trade_volume_in_usd_greater_than=10000` |
| Total market cap, volume, dominance | `/global` |
| Fear & Greed inputs | `/coins/markets` (top 100) + `/global` + the Solana universe |
| LST staking APY (JupSOL, JitoSOL, mSOL) | `/coins/{id}/market_chart` (30d LST/SOL ratio growth) |
| Funding rates, open interest, liquidation map | `/derivatives?include_tickers=unexpired` + `/coins/{id}/market_chart` |
| Prediction settlement when a round is checked late | `/coins/{id}/market_chart?days=1` (price nearest the 5-minute mark) |

Attribution reading "Data by CoinGecko API" appears in the footer and next to every data block and chart.

## How Solana is used

- **Real spot swaps:** users connect Phantom; the server gets a Jupiter quote with `platformFeeBps=100` and a swap transaction with the fee token account (the fee wallet's USDC or wSOL account), and Phantom signs and sends it. Confirmation is read from Solana RPC (`getSignatureStatuses`) and wallet balances from `getBalance` / `getTokenAccountsByOwner`.
- **Real futures:** the server builds a Jupiter Perpetuals `createIncreasePositionMarketRequest` instruction (program `PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu`, JLP pool) plus a 1%-of-margin fee transfer in the same transaction, simulates it, and Phantom signs it. Jupiter keepers fill the request. Open positions are read from the position PDAs with `getMultipleAccounts`; closing uses `createDecreasePositionMarketRequest` and pays out in USDC.
- **Real predictions:** live BTC rounds come from the Jupiter Prediction API (`provider=bisonfi`). The user signs the order and a separate 0.5% USDC fee transfer in one Phantom prompt; the fee is broadcast only after Jupiter confirms the order. Rounds settle on Chainlink BTC/USD and pay $1 per winning share automatically.
- **The market is Solana-only.** All assets come from the Solana ecosystem, short-timeframe charts come from Solana DEX pools, and whale flow comes from onchain swaps (network `solana`). Wallet and transaction links open on Solscan.
- **Native SOL staking APY is read from Solana mainnet RPC:** `getInflationRate`, `getSupply`, `getVoteAccounts` and `getEpochInfo`. The formula is APR = validator inflation ÷ share of supply staked, compounded per epoch.

## Run it locally

Requires Node 20 or newer.

```bash
git clone <this repo> && cd open-candle
npm install
cp .env.example .env.local      # add your CoinGecko key and a random SESSION_SECRET
npm run dev                     # http://localhost:3000
```

The local database is a SQLite file (`open-candle.db`) created on first run.

### Deploy (Vercel)

Serverless functions don't keep local files, so production needs a hosted libSQL database:

1. Create a free database on [Turso](https://turso.tech), or add the Turso integration from the Vercel Marketplace (it sets `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, which the app also reads).
2. Otherwise set `DATABASE_URL=libsql://…` and `DATABASE_AUTH_TOKEN=…` on Vercel.
3. Also set `COINGECKO_API_KEY`, `SESSION_SECRET` and (optionally) `SOLANA_RPC_URL`.
4. Deploy.

### Real mode settings

| Variable | Meaning |
|---|---|
| `FEE_WALLET` | Solana address that receives the platform fee. Its USDC and wSOL token accounts must exist; otherwise swaps run without the fee. |
| `PLATFORM_FEE_BPS` | Fee in basis points (default `100` = 1%). |
| `REAL_MAX_USD` | Per-trade beta cap for swaps, futures margin and prediction stakes (default `100`). |
| `FUTURES_FEE_BPS` | Futures fee in basis points of margin (default `100` = 1%). |
| `PREDICT_FEE_BPS` | Prediction fee in basis points of the stake (default `50` = 0.5%). |
| `JUPITER_API_KEY` | Recommended (free at portal.jup.ag). Needed for Jupiter Prediction orders and higher rate limits. |
| `SOLANA_RPC_URL` | A dedicated RPC (Helius, Triton…) is recommended for real mode. |

### Early-access emails

Emails from the "Real" form are stored in the `waitlist` table. To export them locally:

```bash
sqlite3 open-candle.db "SELECT email, lang, datetime(created_at/1000,'unixepoch') FROM waitlist ORDER BY created_at;"
```

## Stack

- Next.js 15 (App Router) and TypeScript
- libSQL (SQLite or Turso)
- TradingView Lightweight Charts
- Geist font
- No UI framework: hand-written CSS with dark and light themes

## Screenshots

Taken from the live site, [opencandle.fun](https://opencandle.fun), with live CoinGecko data.

**Trade: futures ticket with the liquidation price shown before the order**
![Trade page with futures ticket](docs/screenshots/trade-futures.jpg)

**5-minute predictions**
![5-minute prediction page](docs/screenshots/predict.jpg)

**Market pulse: Fear & Greed model, total market cap, SOL and LST staking APY**
![Market pulse page](docs/screenshots/pulse.jpg)

**Vision**
![Vision page](docs/screenshots/vision.jpg)

## Work done from December 1

This is a new project, and all code was written during the hackathon.

---
Not financial advice. Open Candle uses demo money only.
