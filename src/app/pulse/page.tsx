"use client";
import { useEffect, useState } from "react";
import { useApp, usd, pct, dir } from "@/components/app";
import { Attribution } from "@/components/shell";

/* eslint-disable @typescript-eslint/no-explicit-any */
function useJson(url: string, every = 60_000) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(url, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => alive && (setD(j), setErr(false)))
        .catch(() => alive && setErr(true));
    load();
    const i = setInterval(load, every);
    return () => { alive = false; clearInterval(i); };
  }, [url, every]);
  return { d, err };
}

export default function Pulse() {
  const { t } = useApp();
  const { d: ov } = useJson("/api/pulse/overview", 60_000);
  const g = ov?.global, f = ov?.fear, st = ov?.staking;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Solana · {new Date().toLocaleDateString()}</p>
          <h1>{t("pulse_title")}</h1>
        </div>
        <Attribution />
      </div>

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card stat">
          <div className="label">{t("total_mcap")}</div>
          <div className="val">{usd(g?.totalMarketCap, { compact: true })}</div>
          <div className={`mono small ${dir(g?.change24h)}`}>{pct(g?.change24h)} 24h</div>
        </div>
        <div className="card stat">
          <div className="label">{t("btc_dom")}</div>
          <div className="val">{g ? `${g.btcDominance.toFixed(1)}%` : "—"}</div>
          <div className="mono small muted">SOL {g?.solDominance ? `${g.solDominance.toFixed(2)}%` : "—"}</div>
        </div>
        <div className="card stat">
          <div className="label">24h volume</div>
          <div className="val">{usd(g?.totalVolume, { compact: true })}</div>
          <div className="mono small muted">{g?.coins?.toLocaleString() ?? "—"} coins</div>
        </div>
        <div className="card stat">
          <div className="label">{t("native_sol")} APY</div>
          <div className="val">{st?.native ? `${st.native.apy.toFixed(2)}%` : "—"}</div>
          <div className="mono small muted">{st?.native ? `${st.native.stakedRatio.toFixed(1)}% staked · epoch ${st.native.epoch}` : "Solana RPC"}</div>
        </div>
      </div>

      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h3>{t("fear_greed")}</h3><span className="pill">{t("model")}</span></div>
          {f ? (
            <>
              <Gauge value={f.value} />
              <div className="center" style={{ marginTop: -6, marginBottom: 16 }}>{t(f.label)}</div>
              {f.components.map((c: any) => (
                <div key={c.key} className="row between small" style={{ padding: "5px 0", borderTop: "1px solid var(--row)" }} title={c.formula}>
                  <span className="muted">{c.label}</span>
                  <span className="mono">{Math.round(c.score)}</span>
                </div>
              ))}
              <p className="tiny dim" style={{ marginBottom: 0 }}>Average of four scores, each 0–100, computed from CoinGecko market data. Hover a row for its formula.</p>
            </>
          ) : <div className="empty">{t("loading")}</div>}
        </div>

        <div className="card">
          <div className="card-head"><h3>{t("staking")}</h3><span className="tiny dim">SOL · LSTs</span></div>
          <table className="t">
            <tbody>
              <tr>
                <td>{t("native_sol")}<div className="tiny dim">Solana RPC: inflation ÷ staked share</div></td>
                <td className="r mono">{st?.native ? `${st.native.apy.toFixed(2)}%` : "—"}</td>
              </tr>
              {(st?.lst ?? []).map((l: any) => (
                <tr key={l.id}>
                  <td>{l.symbol}<div className="tiny dim">{l.name} · {l.ratio ? `1 = ${l.ratio.toFixed(4)} SOL` : ""}</div></td>
                  <td className="r mono">{l.apy != null ? `${l.apy.toFixed(2)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tiny dim" style={{ marginBottom: 0 }}>Native APY excludes validator commission and MEV tips. LST APY is implied from the LST/SOL price ratio over 30 days of CoinGecko prices.</p>
        </div>

        <PlatformLiqs rows={ov?.platformLiquidations} />
      </div>

      <div className="grid g2">
        <Whales />
        <LiqMap />
      </div>
    </div>
  );
}

function Gauge({ value }: { value: number }) {
  const a = Math.PI * (1 - value / 100);
  const x = 100 + 80 * Math.cos(a), y = 100 - 80 * Math.sin(a);
  return (
    <svg viewBox="0 0 200 115" width="100%" style={{ maxWidth: 260, display: "block", margin: "0 auto" }}>
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--sel)" strokeWidth="10" />
      <path d={`M20 100 A80 80 0 0 1 ${x} ${y}`} fill="none" stroke="var(--fg)" strokeWidth="10" />
      <text x="100" y="96" textAnchor="middle" fill="var(--fg)" fontSize="34" fontFamily="var(--font-geist-mono)">{value}</text>
    </svg>
  );
}

function PlatformLiqs({ rows }: { rows: any[] | null | undefined }) {
  const { assets } = useApp();
  return (
    <div className="card">
      <div className="card-head"><h3>Open Candle liquidations</h3><span className="tiny dim">last 24h</span></div>
      {!rows?.length && <div className="empty">No demo positions liquidated in the last 24h.</div>}
      {rows?.map((r) => (
        <div key={r.coinId + r.side} className="row between small" style={{ padding: "6px 0", borderBottom: "1px solid var(--row)" }}>
          <span>{assets.find((a) => a.id === r.coinId)?.symbol ?? r.coinId} · {r.side}</span>
          <span className="mono">{r.count} · {usd(r.notional, { compact: true })}</span>
        </div>
      ))}
      <p className="tiny dim" style={{ marginBottom: 0 }}>Real liquidations of Open Candle demo futures, checked against live CoinGecko prices.</p>
    </div>
  );
}

function Whales() {
  const { t } = useApp();
  const { d, err } = useJson("/api/pulse/whales", 120_000);
  const max = Math.max(1, ...(d?.tokens ?? []).map((x: any) => Math.max(x.buys, x.sells)));
  return (
    <div className="card">
      <div className="card-head">
        <div><h3>{t("whales")}</h3><p className="tiny dim" style={{ margin: 0 }}>{t("whales_sub")}</p></div>
        <span className="pill">onchain</span>
      </div>
      {!d && <div className="empty">{err ? t("error") : t("loading")}</div>}
      {d && (
        <>
          <div className="row between tiny dim" style={{ padding: "0 0 4px" }}><span /><span>sells ◂ ▸ buys</span><span>{t("net_flow")}</span></div>
          {d.tokens.map((x: any) => (
            <div className="hbar" key={x.id}>
              <span>{x.symbol}</span>
              <span className="l"><i style={{ width: `${(x.sells / max) * 100}%` }} /></span>
              <span className="rr"><i style={{ width: `${(x.buys / max) * 100}%` }} /></span>
              <span className={`mono r ${dir(x.net)}`} style={{ textAlign: "right" }}>{usd(x.net, { compact: true, sign: true })}</span>
            </div>
          ))}
          <div className="feed" style={{ marginTop: 14 }}>
            <table className="t">
              <tbody>
                {d.feed.map((x: any) => (
                  <tr key={x.tx + x.symbol}>
                    <td className="small">{x.kind === "buy" ? "▲" : "▼"} {x.symbol}</td>
                    <td className="mono small">{usd(x.usd, { compact: true })}</td>
                    <td className="mono tiny muted"><a href={`https://solscan.io/account/${x.wallet}`} target="_blank" rel="noreferrer">{x.wallet.slice(0, 4)}…{x.wallet.slice(-4)}</a></td>
                    <td className="mono tiny dim r"><a href={`https://solscan.io/tx/${x.tx}`} target="_blank" rel="noreferrer">{new Date(x.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ↗</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const LIQ_COINS = [["solana", "SOL"], ["jupiter-exchange-solana", "JUP"], ["dogwifcoin", "WIF"], ["bonk", "BONK"]];

function LiqMap() {
  const { t } = useApp();
  const [coin, setCoin] = useState("solana");
  const { d, err } = useJson(`/api/pulse/liquidations?coin=${coin}`, 120_000);
  const buckets = d ? [...d.buckets].reverse() : [];
  const max = Math.max(1, ...buckets.map((b: any) => Math.max(b.longs, b.shorts)));
  return (
    <div className="card">
      <div className="card-head">
        <div><h3>{t("liq_map")}</h3><p className="tiny dim" style={{ margin: 0 }}>{t("liq_map_sub")}</p></div>
        <span className="pill">{t("model")}</span>
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {LIQ_COINS.map(([id, s]) => <button key={id} className={coin === id ? "on" : ""} onClick={() => setCoin(id)}>{s}</button>)}
      </div>
      {!d && <div className="empty">{err ? t("error") : t("loading")}</div>}
      {d && (
        <>
          <div className="row between small mono" style={{ marginBottom: 10 }}>
            <span className="muted">OI {usd(d.openInterest, { compact: true })}</span>
            <span className="muted">Funding {d.avgFunding != null ? `${(d.avgFunding).toFixed(4)}%` : "—"}</span>
            <span>Price {usd(d.price)}</span>
          </div>
          <div className="liq-row tiny dim" style={{ height: 14 }}><span /><span style={{ textAlign: "right" }}>longs liquidated ◂</span><span>▸ shorts liquidated</span></div>
          <div className="liq">
            {buckets.map((b: any, i: number) => {
              const now = d.price >= b.lo && d.price < b.hi;
              return (
                <div className={`liq-row ${now ? "now" : ""}`} key={i} title={`${usd(b.lo)}–${usd(b.hi)} · longs ${usd(b.longs, { compact: true })} · shorts ${usd(b.shorts, { compact: true })}`}>
                  <span className="mono dim">{i % 4 === 0 || now ? usd(b.lo) : ""}</span>
                  <span className="a"><i style={{ width: `${(b.longs / max) * 100}%` }} /></span>
                  <span className="b"><i style={{ width: `${(b.shorts / max) * 100}%` }} /></span>
                </div>
              );
            })}
          </div>
          <div className="card-head" style={{ marginTop: 18 }}><h3>{t("funding")}</h3><span className="tiny dim">top venues by OI</span></div>
          <table className="t">
            <thead><tr><th>Venue</th><th className="r">Funding</th><th className="r">OI</th></tr></thead>
            <tbody>
              {d.perps.slice(0, 6).map((p: any) => (
                <tr key={p.market + p.symbol}>
                  <td className="small">{p.market}<span className="tiny dim"> · {p.symbol}</span></td>
                  <td className={`r mono small ${dir(p.fundingRate)}`}>{p.fundingRate?.toFixed(4)}%</td>
                  <td className="r mono small">{usd(p.openInterest, { compact: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tiny dim" style={{ marginBottom: 0 }}>Model: open interest from CoinGecko derivatives, assumed opened evenly over the last 24h of hourly prices, split 50/50 long/short across 5×/10×/25×/50×/100× tiers (25/30/25/12/8%), 0.5% maintenance margin.</p>
        </>
      )}
    </div>
  );
}
