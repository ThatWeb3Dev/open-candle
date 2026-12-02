"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useState } from "react";
import { useApp, usd, pct, dir, num } from "@/components/app";
import { Attribution } from "@/components/shell";
import { RealPortfolio } from "@/components/real-portfolio";

export default function Portfolio() {
  const { t, me, meLoaded, setAuthOpen, refreshMe, mode } = useApp();
  const [busy, setBusy] = useState<number | null>(null);
  const [armed, setArmed] = useState(false);

  if (mode === "real") return <RealPortfolio />;
  if (!meLoaded) return <div className="page muted">{t("loading")}</div>;
  if (!me)
    return (
      <div className="page center" style={{ paddingTop: 100 }}>
        <h1 style={{ fontSize: 36, marginBottom: 16 }}>{t("hero_title")}</h1>
        <button className="btn" onClick={() => setAuthOpen("signup")}>{t("start")} →</button>
      </div>
    );

  const close = async (id: number) => {
    setBusy(id);
    await fetch("/api/trade/close", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    setBusy(null);
    refreshMe();
  };
  const reset = async () => {
    if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 5000); return; }
    setArmed(false);
    await fetch("/api/reset", { method: "POST" });
    refreshMe();
  };
  const open = me.positions.filter((p: any) => p.status === "open");
  const closed = me.positions.filter((p: any) => p.status !== "open");

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">{me.username} · {t("demo")}</p>
          <h1>{t("portfolio_title")}</h1>
        </div>
        <div style={{ textAlign: "right" }}>
          <button className="btn ghost sm" onClick={reset}>{armed ? `${t("reset_wallet")} ?` : t("reset_wallet")}</button>
          {armed && <p className="tiny muted" style={{ maxWidth: 260, margin: "8px 0 0" }}>{t("reset_confirm")}</p>}
          <div style={{ marginTop: 8 }}><Attribution /></div>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card stat"><div className="label">{t("equity")}</div><div className="val">{usd(me.equity)}</div><div className={`mono small ${dir(me.pnl)}`}>{usd(me.pnl, { sign: true })} · {pct(me.pnlPct)}</div></div>
        <div className="card stat"><div className="label">{t("cash")}</div><div className="val">{usd(me.cash)}</div><div className="mono small muted">of $1,000 start</div></div>
        <div className="card stat"><div className="label">{t("spot")}</div><div className="val">{usd(me.spotValue)}</div><div className="mono small muted">{me.holdings.length} assets</div></div>
        <div className="card stat"><div className="label">{t("futures")} + {t("nav_predict")}</div><div className="val">{usd(me.perpValue + me.predValue)}</div><div className="mono small muted">{open.length} open</div></div>
      </div>

      <div className="grid g2" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h3>{t("holdings")}</h3></div>
          {!me.holdings.length ? <div className="empty">{t("nothing_yet")} <Link className="link" href="/trade">{t("nav_trade")}</Link></div> : (
            <table className="t">
              <thead><tr><th>{t("asset")}</th><th className="r">{t("qty")}</th><th className="r">{t("avg_cost")}</th><th className="r">{t("value")}</th><th className="r">{t("pnl")}</th></tr></thead>
              <tbody>
                {me.holdings.map((h: any) => (
                  <tr key={h.coinId} className="click" onClick={() => (location.href = `/trade?c=${h.coinId}`)}>
                    <td>{h.symbol}</td>
                    <td className="r mono small">{num(h.qty)}</td>
                    <td className="r mono small">{usd(h.avgCost)}</td>
                    <td className="r mono small">{usd(h.value)}</td>
                    <td className={`r mono small ${dir(h.pnl)}`}>{usd(h.pnl, { sign: true })}<div className="tiny">{pct(h.pnlPct)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="tiny dim" style={{ marginBottom: 0 }}>Avg cost includes the 0.10% fee, so PnL is net of fees.</p>
        </div>

        <div className="card">
          <div className="card-head"><h3>{t("positions")}</h3></div>
          {!open.length ? <div className="empty">{t("nothing_yet")}</div> : (
            <table className="t">
              <thead><tr><th>{t("asset")}</th><th className="r">{t("entry")} / {t("mark")}</th><th className="r">{t("liq_price")}</th><th className="r">{t("pnl")}</th><th /></tr></thead>
              <tbody>
                {open.map((p: any) => (
                  <tr key={p.id}>
                    <td>{p.symbol} <span className="pill">{p.side} {p.leverage}×</span><div className="tiny dim mono">margin {usd(p.margin)}</div></td>
                    <td className="r mono small">{usd(p.entry)}<div className="tiny muted">{usd(p.mark)}</div></td>
                    <td className="r mono small">{usd(p.liq)}<div className="tiny muted">{p.distanceToLiq?.toFixed(2)}% away</div></td>
                    <td className={`r mono small ${dir(p.pnl)}`}>{usd(p.pnl, { sign: true })}<div className="tiny">{pct((p.pnl / p.margin) * 100)}</div></td>
                    <td className="r"><button className="btn ghost sm" disabled={busy === p.id} onClick={() => close(p.id)}>{t("close")}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {closed.length > 0 && (
            <>
              <p className="eyebrow" style={{ marginTop: 18 }}>Closed · 7d</p>
              {closed.slice(0, 8).map((p: any) => (
                <div key={p.id} className="row between small" style={{ padding: "5px 0", borderBottom: "1px solid var(--row)" }}>
                  <span>{p.symbol} {p.side} {p.leverage}× {p.status === "liquidated" && <span className="pill">liquidated</span>}</span>
                  <span className={`mono ${dir(p.pnl)}`}>{usd(p.pnl, { sign: true })}</span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <div className="card-head"><h3>{t("history")}</h3></div>
          {!me.trades.length ? <div className="empty">{t("nothing_yet")}</div> : (
            <div className="feed">
              <table className="t">
                <thead><tr><th>Time</th><th>{t("asset")}</th><th className="r">{t("price")}</th><th className="r">{t("value")}</th><th className="r">{t("fee")}</th><th className="r">{t("pnl")}</th></tr></thead>
                <tbody>
                  {me.trades.map((x: any) => (
                    <tr key={x.id}>
                      <td className="mono tiny muted">{new Date(x.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                      <td className="small">{x.symbol} <span className="tiny muted">{x.kind.replace("_", " ")} {x.side}</span></td>
                      <td className="r mono small">{usd(x.price)}</td>
                      <td className="r mono small">{usd(x.notional)}</td>
                      <td className="r mono small muted">{usd(x.fee)}</td>
                      <td className={`r mono small ${dir(x.pnl)}`}>{x.pnl == null ? "" : usd(x.pnl, { sign: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
