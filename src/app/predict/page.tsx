"use client";
import { useEffect, useState } from "react";
import { useApp, usd, pct, dir } from "@/components/app";
import { CandleChart } from "@/components/chart";
import { Attribution } from "@/components/shell";
import { RealPredict, RealPredictChart } from "@/components/real-predict";
import { RULES } from "@/lib/rules";

const PICKS = ["solana", "jupiter-exchange-solana", "bonk", "dogwifcoin", "jito-governance-token", "pyth-network", "raydium", "render-token"];

export default function Predict() {
  const { t, assets, me, setAuthOpen, refreshMe, mode } = useApp();
  const [coin, setCoin] = useState("solana");
  const [realCoin, setRealCoin] = useState("BTC");
  const [d, setD] = useState<"up" | "down" | null>(null);
  const [stake, setStake] = useState(10);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(Date.now());
  const picks = PICKS.map((id) => assets.find((a) => a.id === id)).filter(Boolean) as typeof assets;
  const a = assets.find((x) => x.id === coin);
  const rounds = me?.predictions ?? [];
  const openRounds = rounds.filter((r: { status: string }) => r.status === "open");

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);
  // settle promptly when a round ends
  useEffect(() => {
    const due = openRounds.some((r: { endAt: number }) => r.endAt <= now && now - r.endAt < 3000);
    if (due) setTimeout(refreshMe, 2500);
  }, [now, openRounds, refreshMe]);

  const go = async () => {
    if (!me) return setAuthOpen("signup");
    if (!d) return;
    setBusy(true);
    setErr("");
    const r = await fetch("/api/predict", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ coinId: coin, direction: d, stake }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error === "insufficient_cash" ? "Not enough cash" : t("error"));
    setD(null);
    refreshMe();
  };

  const mmss = (ms: number) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">{mode === "real" ? "5:00 · 15:00" : "5:00"}</p>
          <h1>{t("predict_title")}</h1>
          <p className="muted" style={{ marginTop: 8 }}>{mode === "real" ? t("predict_real_sub") : t("predict_sub")}</p>
        </div>
        <Attribution />
      </div>
      <div className="predict">
        {mode === "real" ? <RealPredictChart coin={realCoin} /> : <div className="card chart-card">
          <div className="chart-top">
            <div>
              <div className="chips" style={{ marginBottom: 18 }}>
                {picks.map((p) => (
                  <button key={p.id} className={coin === p.id ? "on" : ""} onClick={() => setCoin(p.id)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="coin" src={p.image} alt="" style={{ width: 14, height: 14 }} />{p.symbol}
                  </button>
                ))}
              </div>
              <div className="bigprice">{usd(a?.price)}</div>
              <div className={`mono small ${dir(a?.change1h)}`} style={{ marginTop: 8 }}>1h {pct(a?.change1h)}</div>
            </div>
          </div>
          {a && <CandleChart id={a.id} tf="5m" livePrice={a.price} />}
        </div>}

        <div className="grid" style={{ alignContent: "start" }}>
          {mode === "real" ? (
            <RealPredict coin={realCoin} setCoin={setRealCoin} />
          ) : (
          <div className="card grid">
            <div className="updown">
              <button className={d === "up" ? "on" : ""} onClick={() => setD("up")}>▲ {t("up")}</button>
              <button className={d === "down" ? "on" : ""} onClick={() => setD("down")}>▼ {t("down")}</button>
            </div>
            <div className="field">
              <div className="lbl"><span>{t("stake")}</span><span className="mono">{t("available")} {usd(me?.cash ?? RULES.startingCash)}</span></div>
              <div className="quick">
                {[5, 10, 25, 50, 100].map((s) => (
                  <button key={s} onClick={() => setStake(s)} style={stake === s ? { color: "var(--fg)", borderColor: "var(--fg)" } : {}}>${s}</button>
                ))}
              </div>
            </div>
            <div className="summary mono">
              <div><span>{t("start_price")}</span><span>{usd(a?.price)}</span></div>
              <div><span>Payout if right</span><span>{usd(stake * RULES.predictionPayout)}</span></div>
              <div><span>Loss if wrong</span><span>{usd(-stake)}</span></div>
              <div><span>Unchanged price</span><span>{t("push")}</span></div>
            </div>
            {err && <p className="err small" style={{ margin: 0 }}>{err}</p>}
            <button className="btn full" onClick={go} disabled={busy || (!!me && !d)}>
              {!me ? t("login_to_trade") : busy ? "…" : d ? `${d === "up" ? "▲" : "▼"} ${a?.symbol} · ${usd(stake)} · 5:00` : `${t("up")} / ${t("down")}?`}
            </button>
            <p className="tiny dim" style={{ margin: 0 }}>Settled with the CoinGecko price at the 5-minute mark.</p>
          </div>
          )}

          {mode !== "real" && <div className="card">
            <div className="card-head"><h3>{t("your_rounds")}</h3></div>
            {!rounds.length && <div className="empty">{t("nothing_yet")}</div>}
            <div className="grid" style={{ gap: 10 }}>
              {rounds.slice(0, 12).map((r: { id: number; symbol: string; direction: string; stake: number; startPrice: number; startAt: number; endAt: number; status: string; endPrice: number | null; payout: number | null; livePrice: number | null }) => {
                const open = r.status === "open";
                const ref = open ? r.livePrice : r.endPrice;
                const winning = ref != null && (r.direction === "up" ? ref > r.startPrice : ref < r.startPrice);
                const prog = open ? Math.min(1, (now - r.startAt) / (r.endAt - r.startAt)) : 1;
                return (
                  <div key={r.id} style={{ borderBottom: "1px solid var(--row)", paddingBottom: 10 }}>
                    <div className="row between small">
                      <span>{r.direction === "up" ? "▲" : "▼"} {r.symbol} · <span className="mono">{usd(r.stake)}</span></span>
                      <span className="mono">
                        {open ? (now >= r.endAt ? "settling…" : `${t("ends_in")} ${mmss(r.endAt - now)}`) : r.status === "won" ? `${t("won")} ${usd(r.payout ?? 0, { sign: true })}` : r.status === "lost" ? t("lost") : t("push")}
                      </span>
                    </div>
                    <div className="row between tiny muted mono" style={{ margin: "4px 0 6px" }}>
                      <span>{t("start_price")} {usd(r.startPrice)}</span>
                      <span className={open ? (winning ? "up" : "down") : ""}>{open ? "now" : t("end_price")} {usd(ref)}</span>
                    </div>
                    <div className="bar"><i style={{ width: `${prog * 100}%` }} /></div>
                  </div>
                );
              })}
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}
