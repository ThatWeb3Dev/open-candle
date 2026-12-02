"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp, usd, pct, dir, num, type Asset } from "@/components/app";
import { CandleChart, Spark } from "@/components/chart";
import { RealTicket } from "@/components/real-ticket";
import { RULES, priceImpact, liquidationPrice } from "@/lib/rules";

export default function TradePage() {
  return (
    <Suspense fallback={<div className="page muted">Loading…</div>}>
      <Trade />
    </Suspense>
  );
}

function Trade() {
  const { t, assets, assetsAt, mode } = useApp();
  const sp = useSearchParams();
  const router = useRouter();
  const id = sp.get("c") || "solana";
  const [q, setQ] = useState("");
  const [tf, setTf] = useState("1d");
  const asset = assets.find((a) => a.id === id) ?? assets[0];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return assets.filter((a) => !s || a.symbol.toLowerCase().includes(s) || a.name.toLowerCase().includes(s));
  }, [assets, q]);

  return (
    <div className="trade">
      <div className="card mkts">
        <div className="search">
          <input placeholder={`${t("search")} (${assets.length})`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="list">
          {list.map((a) => (
            <div key={a.id} className={`mrow ${a.id === asset?.id ? "sel" : ""}`} onClick={() => router.replace(`/trade?c=${a.id}`, { scroll: false })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="coin" src={a.image} alt="" />
              <div>
                <div className="sym">{a.symbol} {a.perp && <span className="pill" style={{ marginLeft: 4 }}>perp</span>}</div>
                <div className="tiny dim">{a.name}</div>
              </div>
              <div className="r">
                <div className="mono small">{usd(a.price)}</div>
                <div className={`mono tiny ${dir(a.change24h)}`}>{pct(a.change24h)}</div>
              </div>
            </div>
          ))}
          {!assets.length && <div className="empty">{t("loading")}</div>}
        </div>
      </div>

      <div className="grid" style={{ alignContent: "start" }}>
        {asset && (
          <div className="card chart-card">
            <div className="chart-top">
              <div>
                <div className="row" style={{ marginBottom: 6 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="coin" src={asset.image} alt="" />
                  <span style={{ fontWeight: 500 }}>{asset.symbol}</span>
                  <span className="muted small">{asset.name}</span>
                </div>
                <div className="big">{usd(asset.price)}</div>
                <div className="row small" style={{ marginTop: 6, gap: 16 }}>
                  <span className={`mono ${dir(asset.change1h)}`}>1h {pct(asset.change1h)}</span>
                  <span className={`mono ${dir(asset.change24h)}`}>24h {pct(asset.change24h)}</span>
                  <span className={`mono ${dir(asset.change7d)}`}>7d {pct(asset.change7d)}</span>
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="tabs" style={{ marginBottom: 10 }}>
                  {["5m", "15m", "1d", "7d", "30d"].map((x) => (
                    <button key={x} className={tf === x ? "on" : ""} onClick={() => setTf(x)}>{x === "1d" ? "1D" : x === "7d" ? "1W" : x === "30d" ? "1M" : x}</button>
                  ))}
                </div>
                <div className="tiny muted mono">Vol {usd(asset.volume24h, { compact: true })} · MC {usd(asset.marketCap, { compact: true })}</div>
                {asset.mint && <a className="tiny dim mono" href={`https://solscan.io/token/${asset.mint}`} target="_blank" rel="noreferrer">{asset.mint.slice(0, 4)}…{asset.mint.slice(-4)} ↗</a>}
              </div>
            </div>
            <CandleChart id={asset.id} tf={tf} livePrice={asset.price} />
          </div>
        )}
        <div className="card learn">
          <b style={{ color: "var(--fg)" }}>{t("learn_title")}</b>
          <p style={{ margin: "6px 0" }}>{t("learn_spot")}</p>
          <p style={{ margin: 0 }}>{t("learn_futures")}</p>
          <p className="tiny dim" style={{ marginTop: 10 }}>
            Prices refresh every 15s · last {assetsAt ? new Date(assetsAt).toLocaleTimeString() : "—"} · paper fills at the CoinGecko price ± modeled impact
          </p>
        </div>
      </div>

      {asset && (mode === "real" ? <RealTicket asset={asset} /> : <Ticket asset={asset} />)}
    </div>
  );
}

function Ticket({ asset }: { asset: Asset }) {
  const { t, me, setAuthOpen, refreshMe } = useApp();
  const [mode, setMode] = useState<"spot" | "futures">("spot");
  const [side, setSide] = useState<"buy" | "sell" | "long" | "short">("buy");
  const [amt, setAmt] = useState("100");
  const [lev, setLev] = useState(5);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => { setSide(mode === "spot" ? "buy" : "long"); setErr(""); }, [mode]);
  useEffect(() => { if (!asset.perp && mode === "futures") setMode("spot"); }, [asset.perp, mode]);
  useEffect(() => { if (!toast) return; const i = setTimeout(() => setToast(""), 3000); return () => clearTimeout(i); }, [toast]);

  const a = Number(amt) || 0;
  const cash = me?.cash ?? RULES.startingCash;
  const held = me?.holdings?.find((h: { coinId: string }) => h.coinId === asset.id);
  const heldUsd = held ? held.qty * asset.price : 0;

  let rows: [string, string][] = [];
  let risk: string | null = null;
  if (mode === "spot") {
    const impact = priceImpact(a, asset.volume24h);
    const fill = side === "buy" ? asset.price * (1 + impact) : asset.price * (1 - impact);
    const fee = a * RULES.spotFee;
    rows = [
      [t("est_fill"), usd(fill)],
      [t("impact"), `${(impact * 100).toFixed(3)}%`],
      [`${t("fee")} (0.10%)`, usd(fee)],
      [t("you_get"), side === "buy" ? `${num((a - fee) / fill)} ${asset.symbol}` : usd(a - fee)],
    ];
  } else {
    const notional = a * lev;
    const impact = priceImpact(notional, asset.volume24h);
    const s = side as "long" | "short";
    const entry = s === "long" ? asset.price * (1 + impact) : asset.price * (1 - impact);
    const liq = liquidationPrice(s, entry, lev);
    const fee = notional * RULES.perpFee;
    rows = [
      [t("position_size"), `${usd(notional)} · ${num(notional / entry)} ${asset.symbol}`],
      [t("est_fill"), usd(entry)],
      [`${t("fee")} (0.05%)`, usd(fee)],
      [t("liq_price"), usd(liq)],
    ];
    risk = t("liq_warning", { sym: asset.symbol, price: usd(liq), pct: `${((Math.abs(liq - asset.price) / asset.price) * 100).toFixed(2)}%` });
  }

  const submit = async () => {
    if (!me) return setAuthOpen("signup");
    setBusy(true);
    setErr("");
    const r = mode === "spot"
      ? await fetch("/api/trade/spot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ coinId: asset.id, side, usd: a }) })
      : await fetch("/api/trade/perp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ coinId: asset.id, side, margin: a, leverage: lev }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      const m: Record<string, string> = { insufficient_cash: "Not enough cash", no_position: "Nothing to sell", min_order: "Minimum order is $1", no_perp: t("no_futures"), market_data_unavailable: "Market data unavailable, try again" };
      return setErr(m[j.error] ?? t("error"));
    }
    setToast(`${t("order_done")} · ${usd(j.fill ?? j.entry)}`);
    refreshMe();
  };

  const quick = mode === "spot" && side === "sell" ? heldUsd : cash;
  return (
    <div className="card ticket">
      <div className="tabs">
        <button className={mode === "spot" ? "on" : ""} onClick={() => setMode("spot")}>{t("spot")}</button>
        <button className={mode === "futures" ? "on" : ""} onClick={() => asset.perp && setMode("futures")} disabled={!asset.perp} title={asset.perp ? "" : t("no_futures")}>{t("futures")}</button>
      </div>
      <div className="tabs solid">
        {(mode === "spot" ? ["buy", "sell"] : ["long", "short"]).map((s) => (
          <button key={s} className={side === s ? "on" : ""} onClick={() => setSide(s as typeof side)}>{t(s as "buy")}</button>
        ))}
      </div>
      <div className="field">
        <div className="lbl">
          <span>{mode === "spot" ? t("amount_usd") : t("margin_usd")}</span>
          <span className="mono">{mode === "spot" && side === "sell" ? `${t("holding")} ${usd(heldUsd)}` : `${t("available")} ${usd(cash)}`}</span>
        </div>
        <input className="mono" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} />
        <div className="quick">
          {[0.1, 0.25, 0.5, 1].map((f) => (
            <button key={f} onClick={() => setAmt(String(Math.floor(quick * f * (f === 1 && mode === "futures" ? 1 / (1 + lev * RULES.perpFee) : 1) * 100) / 100))}>{f * 100}%</button>
          ))}
        </div>
      </div>
      {mode === "futures" && (
        <div className="field">
          <div className="lbl"><span>{t("leverage")}</span><span className="mono">{lev}×</span></div>
          <input type="range" min={1} max={RULES.maxLeverage} value={lev} onChange={(e) => setLev(Number(e.target.value))} />
        </div>
      )}
      <div className="summary mono">
        {rows.map(([k, v]) => <div key={k}><span>{k}</span><span>{v}</span></div>)}
      </div>
      {risk && <div className="risk">{risk}</div>}
      {err && <p className="err small" style={{ margin: 0 }}>{err}</p>}
      <button className={`btn full ${me ? (side === "buy" || side === "long" ? "go-up" : "go-down") : ""}`} onClick={submit} disabled={busy || (me && a < RULES.minOrder)}>
        {!me ? t("login_to_trade") : busy ? "…" : `${t(side as "buy")} ${asset.symbol}`}
      </button>
      <div className="row between"><Spark data={asset.sparkline} w={140} h={28} /><span className="tiny dim">7d</span></div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
