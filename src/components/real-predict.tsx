"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useApp, usd } from "./app";
import { signAll, signAndSend } from "./wallet";
import { useBalances } from "./real-ticket";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
type Side = { marketId: string; price: number | null };
type Round = { id: string; provider: string; coin: string; title: string; length: string; openTime: number; closeTime: number; up: Side; down: Side; tradable: boolean };
type Cfg = { maxUsd: number; predict: { feeBps: number; min: number } };

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
// Position fields come from Jupiter's API; read them defensively
const numOf = (p: any, ...keys: string[]) => {
  for (const k of keys) {
    const v = p?.[k];
    if (v != null && v !== "" && !isNaN(Number(v))) return Number(v);
  }
  return null;
};
// Jupiter returns USD amounts in micro-dollars
const usdOf = (p: any, ...keys: string[]) => {
  const v = numOf(p, ...keys);
  return v == null ? null : v / 1e6;
};

export function RealPredict() {
  const { t, wallet, connect } = useApp();
  const { balances, reload } = useBalances();
  const [rounds, setRounds] = useState<Round[]>([]);
  const [roundsErr, setRoundsErr] = useState(false);
  const [coin, setCoin] = useState("BTC");
  const [sel, setSel] = useState<string>("5m");
  const [d, setD] = useState<"up" | "down" | null>(null);
  const [stake, setStake] = useState(5);
  const [cfg, setCfg] = useState<Cfg>({ maxUsd: 100, predict: { feeBps: 50, min: 5 } });
  const [phase, setPhase] = useState<"idle" | "build" | "sign" | "send" | "done" | "failed">("idle");
  const [err, setErr] = useState("");
  const [sig, setSig] = useState("");
  const [pos, setPos] = useState<any[]>([]);
  const [selling, setSelling] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => { fetch("/api/real/config").then((r) => r.json()).then((c) => c.predict && setCfg(c)).catch(() => {}); }, []);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);

  const loadRounds = useCallback(async () => {
    const j = await fetch("/api/real/forecast/rounds", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j?.rounds) { setRounds(j.rounds); setRoundsErr(false); } else setRoundsErr(true);
  }, []);
  const loadPos = useCallback(async () => {
    if (!wallet) return setPos([]);
    const j = await fetch(`/api/real/forecast/positions?wallet=${wallet}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j?.positions) setPos(j.positions);
  }, [wallet]);
  useEffect(() => { loadRounds(); const i = setInterval(loadRounds, 10000); return () => clearInterval(i); }, [loadRounds]);
  useEffect(() => { loadPos(); const i = setInterval(loadPos, 15000); return () => clearInterval(i); }, [loadPos]);

  // refresh as soon as the current round ends
  const coins = [...new Set(rounds.map((r) => r.coin))];
  const forCoin = rounds.filter((r) => r.coin === coin);
  const round = forCoin.find((r) => r.length === sel) ?? forCoin[0];
  const price = round ? (d === "down" ? round.down.price : d === "up" ? round.up.price : null) : null;
  useEffect(() => { if (round && now > round.closeTime + 1500 && now < round.closeTime + 2600) loadRounds(); }, [now, round, loadRounds]);

  const fee = (stake * cfg.predict.feeBps) / 10_000;
  const usdcBal = balances?.tokens.find((x) => x.mint === USDC)?.uiAmount ?? 0;
  const closingSoon = round ? round.closeTime - now < 5000 : true;
  const preErr =
    stake > cfg.maxUsd ? t("over_cap").replace("{cap}", String(cfg.maxUsd))
    : stake < cfg.predict.min ? t("min_stake").replace("{min}", String(cfg.predict.min))
    : wallet && balances && stake + fee > usdcBal + 0.005 ? t("need_usdc")
    : "";

  const errMsg: Record<string, string> = {
    insufficient_funds: t("need_usdc"),
    round_closed: t("round_closed"),
    region_blocked: t("region_blocked"),
    over_beta_cap: t("over_cap").replace("{cap}", String(cfg.maxUsd)),
    under_min: t("min_stake").replace("{min}", String(cfg.predict.min)),
  };

  const go = async () => {
    if (!wallet) { await connect(); return; }
    if (!round || !d || preErr) return;
    setErr(""); setSig(""); setPhase("build");
    try {
      const marketId = d === "up" ? round.up.marketId : round.down.marketId;
      const r = await fetch("/api/real/forecast/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, marketId, usd: stake }) });
      const j = await r.json();
      if (!r.ok) { setErr(errMsg[j.error] ?? `${t("error")} (${j.error})`); setPhase("idle"); return; }
      setPhase("sign");
      const [signedOrder, signedFee] = await signAll([j.transaction, j.feeTransaction]);
      setPhase("send");
      const x = await fetch("/api/real/forecast/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signedTransaction: signedOrder, context: j.context, signedFee }) });
      const xj = await x.json();
      if (!x.ok) { setErr(errMsg[xj.error] ?? `${t("error")} (${xj.error})`); setPhase("failed"); return; }
      setSig(xj.signature);
      setPhase("done");
      setD(null);
      reload();
      setTimeout(loadPos, 1500);
    } catch (e: any) {
      setPhase(String(e?.message || "").includes("User rejected") ? "idle" : "failed");
    }
  };

  const sell = async (pk: string) => {
    if (!wallet) return;
    setSelling(pk); setErr("");
    try {
      const r = await fetch("/api/real/forecast/sell", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, position: pk }) });
      const j = await r.json();
      if (!r.ok) { setErr(errMsg[j.error] ?? `${t("error")} (${j.error})`); setSelling(""); return; }
      const [signed] = await signAll([j.transaction]);
      await fetch("/api/real/forecast/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signedTransaction: signed, context: j.context, requireFee: false }) });
      reload();
      setTimeout(loadPos, 1500);
    } catch {}
    setSelling("");
  };

  const claim = async (pk: string) => {
    if (!wallet) return;
    setSelling(pk); setErr("");
    try {
      const r = await fetch("/api/real/forecast/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, position: pk }) });
      const j = await r.json();
      if (!r.ok) { setErr(`${t("error")} (${j.error})`); setSelling(""); return; }
      await signAndSend(j.transaction);
      reload();
      setTimeout(loadPos, 3000);
    } catch {}
    setSelling("");
  };

  const busy = phase === "build" || phase === "sign" || phase === "send";
  const lengths = [...new Set(forCoin.map((r) => r.length))];

  return (
    <>
      <div className="card grid">
        <div className="row between">
          <span className="real-badge"><span className="lt-dot" />{t("real_beta")}</span>
          <span className="tiny muted">Polymarket · Jupiter</span>
        </div>
        {coins.length > 1 && (
          <div className="quick">
            {coins.map((c) => <button key={c} onClick={() => { setCoin(c); setD(null); }} style={coin === c ? { color: "var(--fg)", borderColor: "var(--fg)" } : {}}>{c}</button>)}
          </div>
        )}
        {lengths.length > 1 && (
          <div className="tabs">
            {lengths.map((l) => <button key={l} className={sel === l ? "on" : ""} onClick={() => setSel(l)}>{l}</button>)}
          </div>
        )}
        {round ? (
          <div className="row between small mono">
            <span>{round.title}</span>
            <span>{t("ends_in")} {mmss(round.closeTime - now)}</span>
          </div>
        ) : (
          <div className="tiny muted">{roundsErr ? t("error") : t("loading_rounds")}</div>
        )}
        <div className="updown">
          <button className={d === "up" ? "on" : ""} onClick={() => setD("up")}>▲ {t("up")}{round?.up.price ? <span className="tiny mono" style={{ display: "block", opacity: 0.7 }}>{Math.round(round.up.price * 100)}¢</span> : null}</button>
          <button className={d === "down" ? "on" : ""} onClick={() => setD("down")}>▼ {t("down")}{round?.down.price ? <span className="tiny mono" style={{ display: "block", opacity: 0.7 }}>{Math.round(round.down.price * 100)}¢</span> : null}</button>
        </div>
        <div className="field">
          <div className="lbl"><span>{t("stake")}</span><span className="mono">{wallet ? `USDC ${usd(usdcBal)}` : `max ${usd(cfg.maxUsd)}`}</span></div>
          <div className="quick">
            {[5, 10, 25, 50, 100].map((s) => (
              <button key={s} onClick={() => setStake(s)} style={stake === s ? { color: "var(--fg)", borderColor: "var(--fg)" } : {}}>${s}</button>
            ))}
          </div>
        </div>
        <div className="summary mono">
          <div><span>{t("stake")}</span><span>{usd(stake)}</span></div>
          <div><span>{t("oc_fee")}</span><span>{usd(fee)}</span></div>
          <div><span>{t("payout_rule")}</span><span>{price ? usd(stake / price) : `$1 / ${t("share")}`}</span></div>
          {(preErr || err) && <div><span className="err">{preErr || err}</span><span /></div>}
        </div>
        <p className="tiny dim" style={{ margin: 0 }}>{t("forecast_note")}</p>

        {phase === "sign" && <div className="status-line">{t("confirm_in_wallet")}</div>}
        {(phase === "send" || phase === "build") && <div className="status-line">…</div>}
        {phase === "done" && <div className="status-line" style={{ color: "var(--up)" }}><span>✓ {t("order_sent")}</span>{sig && <a className="link tiny" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{t("view_solscan")} ↗</a>}</div>}
        {phase === "failed" && <div className="status-line" style={{ color: "var(--down)" }}><span>{t("swap_failed")}</span></div>}

        <button className={`btn full ${wallet && d ? (d === "up" ? "go-up" : "go-down") : ""}`} onClick={go} disabled={!!wallet && (busy || !d || !round || closingSoon || !!preErr)}>
          {!wallet ? t("connect_phantom") : busy ? "…" : closingSoon ? t("round_closed") : d ? `${d === "up" ? "▲" : "▼"} ${coin} · ${usd(stake)} · ${round?.length}` : `${t("up")} / ${t("down")}?`}
        </button>
      </div>

      {wallet && (
        <div className="card">
          <div className="card-head"><h3>{t("your_rounds")}</h3></div>
          {!pos.length && <div className="empty">{t("nothing_yet")}</div>}
          <div className="grid" style={{ gap: 10 }}>
            {pos.map((p) => {
              const pk = String(p.pubkey ?? p.positionPubkey ?? p.address ?? "");
              const mid = String(p.marketId ?? "");
              const r = rounds.find((x) => x.up.marketId === mid || x.down.marketId === mid);
              const side = mid.endsWith("-UP") || r?.up.marketId === mid || /up/i.test(String(p.marketTitle ?? p.title ?? "")) ? "up" : "down";
              const label = String(p.eventTitle ?? p.eventMetadata?.title ?? r?.title ?? (mid.startsWith("BISON") ? "BTC" : "")).replace(/ Up or Down/, "");
              const claimable = p.claimable === true || p.status === "claimable";
              const cost = usdOf(p, "totalCostUsd", "costUsd", "sizeUsd");
              const value = usdOf(p, "valueUsd", "currentValueUsd", "marketValueUsd");
              const pnl = usdOf(p, "pnlUsd", "unrealizedPnlUsd");
              const contracts = numOf(p, "contractsDecimal", "contracts");
              return (
                <div key={pk || p.marketId} style={{ borderBottom: "1px solid var(--row)", paddingBottom: 10 }}>
                  <div className="row between small">
                    <span>{side === "up" ? "▲" : "▼"} {label} · {t(side)}{contracts != null ? ` · ${contracts} ${t("share")}` : ""}</span>
                    <span className="mono">{p.status ?? ""}</span>
                  </div>
                  <div className="row between tiny muted mono" style={{ margin: "4px 0 6px" }}>
                    <span>{cost != null ? `${t("stake")} ${usd(cost)}` : ""}</span>
                    <span className={pnl != null ? (pnl >= 0 ? "up" : "down") : ""}>{value != null ? usd(value) : ""}{pnl != null ? ` (${usd(pnl, { sign: true })})` : ""}</span>
                  </div>
                  {pk && claimable && <button className="btn full go-up" onClick={() => claim(pk)} disabled={!!selling}>{selling === pk ? "…" : t("claim")}</button>}
                  {pk && !claimable && <button className="btn ghost full" onClick={() => sell(pk)} disabled={!!selling}>{selling === pk ? "…" : t("sell_early")}</button>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

export function BtcCard() {
  const { t } = useApp();
  const [p, setP] = useState<Record<string, number>>({});
  useEffect(() => {
    const load = () => fetch("/api/real/futures/prices").then((r) => r.json()).then((j) => j.prices && setP(j.prices)).catch(() => {});
    load();
    const i = setInterval(load, 15000);
    return () => clearInterval(i);
  }, []);
  return (
    <div className="card chart-card">
      <div className="chart-top">
        <div style={{ width: "100%" }}>
          {[["BTC", "bitcoin"], ["ETH", "ethereum"], ["SOL", "solana"]].map(([s, id]) => (
            <div key={s} className="row between" style={{ padding: "10px 0", borderBottom: "1px solid var(--row)" }}>
              <span className="eyebrow" style={{ margin: 0 }}>{s} / USD</span>
              <span className="mono" style={{ fontSize: 22 }}>{usd(p[id])}</span>
            </div>
          ))}
          <p className="muted small" style={{ marginTop: 14, lineHeight: 1.5 }}>{t("predict_real_how")}</p>
        </div>
      </div>
    </div>
  );
}
