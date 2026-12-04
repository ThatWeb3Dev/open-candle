"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp, usd, num, type Asset } from "./app";
import { RealFutures } from "./real-futures";
import { signAndSend } from "./wallet";

const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL_RESERVE = 0.01; // keep a little SOL for network fees

type Balances = { sol: number; tokens: { mint: string; amount: string; decimals: number; uiAmount: number }[] };
type Config = { feeBps: number; maxUsd: number };

export function useBalances() {
  const { wallet } = useApp();
  const [b, setB] = useState<Balances | null>(null);
  const load = useCallback(async () => {
    if (!wallet) return setB(null);
    try {
      const r = await fetch(`/api/real/balances?wallet=${wallet}`, { cache: "no-store" });
      if (r.ok) setB(await r.json());
    } catch {}
  }, [wallet]);
  useEffect(() => { load(); }, [load]);
  return { balances: b, reload: load };
}

export function RealTicket({ asset }: { asset: Asset }) {
  const { t, wallet, connect, assets } = useApp();
  const { balances, reload } = useBalances();
  const [tab, setTab] = useState<"spot" | "futures">("spot");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [base, setBase] = useState<"USDC" | "SOL">("USDC");
  const [amt, setAmt] = useState("10");
  const [cfg, setCfg] = useState<Config>({ feeBps: 100, maxUsd: 100 });
  const [q, setQ] = useState<any>(null);
  const [qErr, setQErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState<"idle" | "sign" | "confirm" | "done" | "failed">("idle");
  const [sig, setSig] = useState("");
  const seq = useRef(0);

  useEffect(() => { fetch("/api/real/config").then((r) => r.json()).then((c) => setCfg({ feeBps: c.feeBps, maxUsd: c.maxUsd })).catch(() => {}); }, []);
  const isSol = asset.id === "solana";
  const isUsdc = asset.id === "usd-coin";
  useEffect(() => { if (isSol) setBase("USDC"); if (isUsdc) setBase("SOL"); }, [isSol, isUsdc]);

  const solPrice = assets.find((a) => a.id === "solana")?.price ?? 0;
  const baseMint = base === "USDC" ? USDC : WSOL;
  const baseDec = base === "USDC" ? 6 : 9;
  const basePrice = base === "USDC" ? 1 : solPrice;
  const assetMint = isSol ? WSOL : asset.mint;

  const baseBal = base === "USDC" ? balances?.tokens.find((x) => x.mint === USDC)?.uiAmount ?? 0 : Math.max(0, (balances?.sol ?? 0) - SOL_RESERVE);
  const held = isSol
    ? { uiAmount: Math.max(0, (balances?.sol ?? 0) - SOL_RESERVE), decimals: 9 }
    : balances?.tokens.find((x) => x.mint === asset.mint) ?? null;
  const availableUsd = side === "buy" ? baseBal * basePrice : (held?.uiAmount ?? 0) * asset.price;

  const usdAmt = Number(amt) || 0;
  const inputMint = side === "buy" ? baseMint : assetMint;
  const outputMint = side === "buy" ? assetMint : baseMint;

  let atomic = "0";
  if (usdAmt > 0) {
    if (side === "buy" && basePrice > 0) atomic = Math.floor((usdAmt / basePrice) * 10 ** baseDec).toString();
    if (side === "sell" && held && asset.price > 0) atomic = Math.floor(Math.min(usdAmt / asset.price, held.uiAmount) * 10 ** held.decimals).toString();
  }

  const preErr = !assetMint
    ? t("not_tradable")
    : usdAmt > cfg.maxUsd
      ? t("over_cap").replace("{cap}", String(cfg.maxUsd))
      : wallet && balances && usdAmt > availableUsd + 0.005
        ? t("insufficient")
        : "";

  // debounced quote
  useEffect(() => {
    setQ(null);
    setQErr("");
    if (!assetMint || !(usdAmt > 0) || preErr || atomic === "0" || tab !== "spot") return;
    const my = ++seq.current;
    setLoading(true);
    const h = setTimeout(async () => {
      try {
        const r = await fetch(`/api/real/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${atomic}`, { cache: "no-store" });
        const j = await r.json();
        if (my !== seq.current) return;
        if (!r.ok) setQErr(j.error || "error");
        else setQ(j);
      } catch {
        if (my === seq.current) setQErr("network");
      }
      if (my === seq.current) setLoading(false);
    }, 600);
    return () => clearTimeout(h);
  }, [inputMint, outputMint, atomic, assetMint, usdAmt, preErr, tab]);

  const swap = async () => {
    if (!wallet) { await connect(); return; }
    if (!q) return;
    setPhase("sign");
    setSig("");
    try {
      const r = await fetch("/api/real/swap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quoteResponse: q.quote, wallet }) });
      const j = await r.json();
      if (!r.ok) { setQErr(j.error || "swap_build_failed"); setQ(null); setPhase("idle"); return; }
      const signature = await signAndSend(j.swapTransaction);
      setSig(signature);
      setPhase("confirm");
      for (let i = 0; i < 40; i++) {
        await new Promise((res) => setTimeout(res, 1500));
        const s = await fetch(`/api/real/status?sig=${signature}`).then((x) => x.json()).catch(() => null);
        if (s?.failed) throw new Error("failed_onchain");
        if (s?.status === "confirmed" || s?.status === "finalized") {
          setPhase("done");
          fetch("/api/real/record", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ signature, wallet, inSymbol: q.display.inSymbol, outSymbol: q.display.outSymbol, inAmount: q.display.inAmount, outAmount: q.display.outAmount, usd: q.display.usd, feeBps: q.display.feeBps }),
          }).catch(() => {});
          reload();
          setTimeout(reload, 4000);
          return;
        }
      }
      setPhase("confirm"); // still pending; user can check Solscan
    } catch (e: any) {
      setPhase(String(e?.message || "").includes("User rejected") ? "idle" : "failed");
    }
  };

  const errMsg: Record<string, string> = {
    over_beta_cap: t("over_cap").replace("{cap}", String(cfg.maxUsd)),
    unsupported_token: t("not_tradable"),
    bad_amount: t("insufficient"),
    insufficient_funds: t("insufficient"),
    simulation_failed: t("swap_failed"),
  };

  return (
    <div className="card ticket">
      <div className="row between">
        <span className="real-badge"><span className="lt-dot" />{t("real_beta")}</span>
        {wallet && <span className="tiny muted mono">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>}
      </div>
      <div className="tabs">
        <button className={tab === "spot" ? "on" : ""} onClick={() => setTab("spot")}>{t("spot")}</button>
        <button className={tab === "futures" ? "on" : ""} onClick={() => setTab("futures")}>{t("futures")}</button>
      </div>
      {tab === "futures" ? (
        <RealFutures defaultMarket={asset.id} />
      ) : (
        <>
          <div className="tabs solid">
            <button className={side === "buy" ? "on" : ""} onClick={() => setSide("buy")}>{t("buy")}</button>
            <button className={side === "sell" ? "on" : ""} onClick={() => setSide("sell")}>{t("sell")}</button>
          </div>
          {!isSol && !isUsdc && (
            <div className="field">
              <div className="lbl"><span>{side === "buy" ? t("pay_with") : t("receive_in")}</span></div>
              <div className="quick">
                {(["USDC", "SOL"] as const).map((b) => (
                  <button key={b} onClick={() => setBase(b)} style={base === b ? { color: "var(--fg)", borderColor: "var(--fg)" } : {}}>{b}</button>
                ))}
              </div>
            </div>
          )}
          <div className="field">
            <div className="lbl">
              <span>{t("amount_usd")}</span>
              <span className="mono">{wallet ? `${side === "buy" ? t("available") : t("holding")} ${usd(availableUsd)}` : `max ${usd(cfg.maxUsd)}`}</span>
            </div>
            <input className="mono" inputMode="decimal" value={amt} onChange={(e) => { setAmt(e.target.value.replace(/[^0-9.]/g, "")); setPhase("idle"); }} />
            <div className="quick">
              {[5, 10, 25, 50].map((v) => <button key={v} onClick={() => { setAmt(String(v)); setPhase("idle"); }}>${v}</button>)}
              {wallet && <button onClick={() => { setAmt(String(Math.floor(Math.min(availableUsd, cfg.maxUsd) * 100) / 100)); setPhase("idle"); }}>{t("max")}</button>}
            </div>
          </div>

          <div className="summary mono">
            {q ? (
              <>
                <div><span>{t("you_pay")}</span><span>{num(q.display.inAmount)} {q.display.inSymbol}</span></div>
                <div><span>{t("you_receive")}</span><span>{num(q.display.outAmount)} {q.display.outSymbol}</span></div>
                <div><span>{t("min_received")}</span><span>{num(q.display.minOut)} {q.display.outSymbol}</span></div>
                <div><span>{t("impact")}</span><span>{q.display.priceImpactPct.toFixed(3)}%</span></div>
                <div><span>{t("oc_fee")} ({(q.display.feeBps / 100).toFixed(2)}%)</span><span>{usd(q.display.feeUsd)}</span></div>
                {q.display.route && <div><span>Route</span><span className="tiny" style={{ textAlign: "right" }}>{q.display.route}</span></div>}
              </>
            ) : (
              <div><span>{preErr || (qErr ? (errMsg[qErr] ?? `${t("error")} (${qErr})`) : loading ? t("getting_quote") : "—")}</span><span /></div>
            )}
          </div>
          <p className="tiny dim" style={{ margin: 0 }}>{t("network_fee")} Slippage 0.5%.</p>

          {phase === "sign" && <div className="status-line">{t("confirm_in_wallet")}</div>}
          {phase === "confirm" && <div className="status-line"><span>{t("confirming")}</span>{sig && <a className="link tiny" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{t("view_solscan")} ↗</a>}</div>}
          {phase === "done" && <div className="status-line" style={{ color: "var(--up)" }}><span>✓ {t("swap_done")}</span><a className="link tiny" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{t("view_solscan")} ↗</a></div>}
          {phase === "failed" && <div className="status-line" style={{ color: "var(--down)" }}><span>{t("swap_failed")}</span>{sig && <a className="link tiny" href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">{t("view_solscan")} ↗</a>}</div>}

          <button
            className={`btn full ${wallet ? (side === "buy" ? "go-up" : "go-down") : ""}`}
            onClick={swap}
            disabled={!!wallet && (!q || phase === "sign" || phase === "confirm")}
          >
            {!wallet ? t("connect_phantom") : phase === "sign" || phase === "confirm" ? "…" : `${t(side)} ${asset.symbol} · ${t("swap_with_phantom")}`}
          </button>
          <p className="tiny dim" style={{ margin: 0 }}>Swaps routed by Jupiter on Solana mainnet. Open Candle never holds your funds.</p>
        </>
      )}
    </div>
  );
}
