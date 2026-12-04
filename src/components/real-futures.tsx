"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { useApp, usd, pct, dir } from "./app";
import { signAndSend } from "./wallet";
import { useBalances } from "./real-ticket";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const MARKETS = [
  { key: "SOL", id: "solana" },
  { key: "BTC", id: "bitcoin" },
  { key: "ETH", id: "ethereum" },
] as const;
type Cfg = { maxUsd: number; futures: { feeBpsOfMargin: number; minMargin: number; maxLeverage: number } };

async function waitConfirmed(sig: string) {
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const s = await fetch(`/api/real/status?sig=${sig}`).then((x) => x.json()).catch(() => null);
    if (s?.failed) throw new Error("failed_onchain");
    if (s?.status === "confirmed" || s?.status === "finalized") return;
  }
}

export function RealFutures({ defaultMarket }: { defaultMarket?: string }) {
  const { t, wallet, connect, assets } = useApp();
  const { balances, reload } = useBalances();
  const [market, setMarket] = useState<"SOL" | "BTC" | "ETH">(defaultMarket === "solana" ? "SOL" : "SOL");
  const [side, setSide] = useState<"long" | "short">("long");
  const [pay, setPay] = useState<"USDC" | "SOL">("USDC");
  const [amt, setAmt] = useState("10");
  const [lev, setLev] = useState(5);
  const [cfg, setCfg] = useState<Cfg>({ maxUsd: 100, futures: { feeBpsOfMargin: 100, minMargin: 10, maxLeverage: 20 } });
  const [phase, setPhase] = useState<"idle" | "build" | "sign" | "confirm" | "done" | "failed">("idle");
  const [err, setErr] = useState("");
  const [sig, setSig] = useState("");
  const [pos, setPos] = useState<any[]>([]);
  const [closing, setClosing] = useState("");
  const [prices, setPrices] = useState<Record<string, number>>({});

  useEffect(() => { fetch("/api/real/config").then((r) => r.json()).then((c) => c.futures && setCfg(c)).catch(() => {}); }, []);
  useEffect(() => {
    const load = () => fetch("/api/real/futures/prices").then((r) => r.json()).then((j) => j.prices && setPrices(j.prices)).catch(() => {});
    load();
    const i = setInterval(load, 15000);
    return () => clearInterval(i);
  }, []);

  const loadPos = useCallback(async () => {
    if (!wallet) return setPos([]);
    const j = await fetch(`/api/real/futures/positions?wallet=${wallet}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j?.positions) setPos(j.positions);
  }, [wallet]);
  useEffect(() => {
    loadPos();
    const i = setInterval(loadPos, 10000);
    return () => clearInterval(i);
  }, [loadPos]);

  const solPrice = assets.find((a) => a.id === "solana")?.price ?? prices.solana ?? 0;
  const mark = prices[MARKETS.find((m) => m.key === market)!.id] ?? (market === "SOL" ? solPrice : 0);
  const margin = Number(amt) || 0;
  const feeUsd = (margin * cfg.futures.feeBpsOfMargin) / 10_000;
  const bal = pay === "USDC" ? balances?.tokens.find((x) => x.mint === USDC)?.uiAmount ?? 0 : Math.max(0, (balances?.sol ?? 0) - 0.02) * solPrice;
  const liq = mark ? (side === "long" ? mark * (1 - 1 / lev + 0.01) : mark * (1 + 1 / lev - 0.01)) : 0;

  const preErr =
    margin > cfg.maxUsd ? t("over_cap").replace("{cap}", String(cfg.maxUsd))
    : margin > 0 && margin < cfg.futures.minMargin ? t("min_margin").replace("{min}", String(cfg.futures.minMargin))
    : wallet && balances && margin + feeUsd > bal + 0.005 ? t("insufficient")
    : "";

  const errMsg: Record<string, string> = {
    insufficient_funds: t("insufficient"),
    over_beta_cap: t("over_cap").replace("{cap}", String(cfg.maxUsd)),
    under_min: t("min_margin").replace("{min}", String(cfg.futures.minMargin)),
    simulation_failed: t("swap_failed"),
    no_route: t("swap_failed"),
  };

  const open = async () => {
    if (!wallet) { await connect(); return; }
    if (preErr || !(margin > 0)) return;
    setErr(""); setSig(""); setPhase("build");
    try {
      const r = await fetch("/api/real/futures/open", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet, market, side, margin, leverage: lev, pay }),
      });
      const j = await r.json();
      if (!r.ok) { setErr(errMsg[j.error] ?? `${t("error")} (${j.error})`); setPhase("idle"); return; }
      setPhase("sign");
      const s = await signAndSend(j.transaction);
      setSig(s);
      setPhase("confirm");
      await waitConfirmed(s);
      setPhase("done");
      reload();
      // keepers fill the request within a few seconds
      for (const d of [3000, 7000, 15000]) setTimeout(loadPos, d);
    } catch (e: any) {
      setPhase(String(e?.message || "").includes("User rejected") ? "idle" : "failed");
    }
  };

  const close = async (address: string) => {
    if (!wallet) return;
    setClosing(address); setErr("");
    try {
      const r = await fetch("/api/real/futures/close", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, position: address }) });
      const j = await r.json();
      if (!r.ok) { setErr(errMsg[j.error] ?? `${t("error")} (${j.error})`); setClosing(""); return; }
      const s = await signAndSend(j.transaction);
      await waitConfirmed(s);
      for (const d of [3000, 7000, 15000]) setTimeout(() => { loadPos(); reload(); }, d);
    } catch {}
    setClosing("");
  };

  const busy = phase === "build" || phase === "sign" || phase === "confirm";

  return (
    <>
      <div className="quick">
        {MARKETS.map((m) => (
          <button key={m.key} onClick={() => { setMarket(m.key); setPhase("idle"); }} style={market === m.key ? { color: "var(--fg)", borderColor: "var(--fg)" } : {}}>{m.key}-PERP</button>
        ))}
      </div>
      <div className="row between small mono"><span className="muted">{t("mark_price")}</span><span>{usd(mark)}</span></div>
      <div className="tabs solid">
        <button className={side === "long" ? "on" : ""} onClick={() => setSide("long")}>{t("long")}</button>
        <button className={side === "short" ? "on" : ""} onClick={() => setSide("short")}>{t("short")}</button>
      </div>
      <div className="field">
        <div className="lbl"><span>{t("pay_with")}</span></div>
        <div className="quick">
          {(["USDC", "SOL"] as const).map((b) => (
            <button key={b} onClick={() => setPay(b)} style={pay === b ? { color: "var(--fg)", borderColor: "var(--fg)" } : {}}>{b}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <div className="lbl">
          <span>{t("margin_usd")}</span>
          <span className="mono">{wallet ? `${t("available")} ${usd(bal)}` : `max ${usd(cfg.maxUsd)}`}</span>
        </div>
        <input className="mono" inputMode="decimal" value={amt} onChange={(e) => { setAmt(e.target.value.replace(/[^0-9.]/g, "")); setPhase("idle"); }} />
        <div className="quick">
          {[10, 25, 50, 100].map((v) => <button key={v} onClick={() => { setAmt(String(v)); setPhase("idle"); }}>${v}</button>)}
        </div>
      </div>
      <div className="field">
        <div className="lbl"><span>{t("leverage")}</span><span className="mono">{lev}×</span></div>
        <input type="range" min={2} max={cfg.futures.maxLeverage} step={1} value={lev} onChange={(e) => setLev(Number(e.target.value))} />
      </div>
      <div className="summary mono">
        <div><span>{t("position_size")}</span><span>{usd(margin * lev)}</span></div>
        <div><span>{t("liq_price")} ≈</span><span>{usd(liq)}</span></div>
        <div><span>{t("oc_fee")}</span><span>{usd(feeUsd)}</span></div>
        {(preErr || err) && <div><span className="err">{preErr || err}</span><span /></div>}
      </div>
      <p className="tiny dim" style={{ margin: 0 }}>{t("perps_note")}</p>

      {phase === "sign" && <div className="status-line">{t("confirm_in_wallet")}</div>}
      {phase === "confirm" && <div className="status-line"><span>{t("confirming")}</span>{sig && <a className="link tiny" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{t("view_solscan")} ↗</a>}</div>}
      {phase === "done" && <div className="status-line" style={{ color: "var(--up)" }}><span>✓ {t("order_sent")}</span><a className="link tiny" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{t("view_solscan")} ↗</a></div>}
      {phase === "failed" && <div className="status-line" style={{ color: "var(--down)" }}><span>{t("swap_failed")}</span>{sig && <a className="link tiny" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{t("view_solscan")} ↗</a>}</div>}

      <button className={`btn full ${wallet ? (side === "long" ? "go-up" : "go-down") : ""}`} onClick={open} disabled={!!wallet && (busy || !!preErr || !(margin > 0))}>
        {!wallet ? t("connect_phantom") : busy ? "…" : `${t(side)} ${market} ${lev}× · ${usd(margin)}`}
      </button>

      {wallet && (
        <div className="grid" style={{ gap: 8 }}>
          <div className="lbl small"><span>{t("open_positions")}</span></div>
          {!pos.length && <div className="tiny muted">{t("nothing_yet")}</div>}
          {pos.map((p) => (
            <div key={p.address} style={{ borderTop: "1px solid var(--row)", paddingTop: 8 }}>
              <div className="row between small">
                <span><b className={p.side === "long" ? "up" : "down"}>{t(p.side)}</b> {p.market} · <span className="mono">{(p.sizeUsd / p.collateralUsd).toFixed(1)}×</span></span>
                <span className={`mono ${dir(p.pnlUsd)}`}>{usd(p.pnlUsd, { sign: true })} ({pct(p.pnlPct)})</span>
              </div>
              <div className="row between tiny muted mono" style={{ margin: "4px 0 6px" }}>
                <span>{t("entry")} {usd(p.entry)} · {t("size")} {usd(p.sizeUsd)}</span>
                <span>{t("liq_price")} {usd(p.liqEstimate)}</span>
              </div>
              <button className="btn ghost full" onClick={() => close(p.address)} disabled={!!closing}>{closing === p.address ? "…" : t("close_to_sol")}</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
