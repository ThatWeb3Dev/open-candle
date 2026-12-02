"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useApp, usd, num } from "./app";
import { useBalances } from "./real-ticket";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export function RealPortfolio() {
  const { t, wallet, connect, assets } = useApp();
  const { balances } = useBalances();
  const [hist, setHist] = useState<any[]>([]);
  useEffect(() => {
    if (!wallet) return;
    fetch(`/api/real/history?wallet=${wallet}`).then((r) => r.json()).then((j) => setHist(j.swaps ?? [])).catch(() => {});
  }, [wallet]);

  if (!wallet)
    return (
      <div className="page center" style={{ paddingTop: 100 }}>
        <p className="eyebrow">{t("real_beta")}</p>
        <h1 style={{ fontSize: 36, marginBottom: 16 }}>{t("wallet_holdings")}</h1>
        <button className="btn" onClick={() => connect()}>{t("connect_phantom")}</button>
      </div>
    );

  const sol = assets.find((a) => a.id === "solana");
  const rows = [
    ...(balances ? [{ key: "sol", symbol: "SOL", image: sol?.image ?? "", qty: balances.sol, price: sol?.price ?? 0 }] : []),
    ...(balances?.tokens ?? [])
      .map((tk) => {
        if (tk.mint === USDC) return { key: tk.mint, symbol: "USDC", image: "", qty: tk.uiAmount, price: 1 };
        const a = assets.find((x) => x.mint === tk.mint);
        return a ? { key: tk.mint, symbol: a.symbol, image: a.image, qty: tk.uiAmount, price: a.price } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x),
  ].sort((a, b) => b.qty * b.price - a.qty * a.price);
  const total = rows.reduce((s, r) => s + r.qty * r.price, 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">{t("real_beta")} · <a className="link" href={`https://solscan.io/account/${wallet}`} target="_blank" rel="noreferrer">{wallet.slice(0, 4)}…{wallet.slice(-4)}</a></p>
          <h1>{t("wallet_holdings")}</h1>
        </div>
        <div className="card stat" style={{ minWidth: 220 }}><div className="label">{t("value")}</div><div className="val">{usd(total)}</div></div>
      </div>
      <div className="grid g2">
        <div className="card">
          <div className="card-head"><h3>{t("wallet_holdings")}</h3><span className="tiny dim">Solana mainnet</span></div>
          {!balances ? <div className="empty">{t("loading")}</div> : !rows.length ? <div className="empty">{t("nothing_yet")}</div> : (
            <table className="t">
              <thead><tr><th>{t("asset")}</th><th className="r">{t("qty")}</th><th className="r">{t("price")}</th><th className="r">{t("value")}</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td><span className="row">{r.image && <img className="coin" src={r.image} alt="" />}{r.symbol}</span></td>
                    <td className="r mono small">{num(r.qty)}</td>
                    <td className="r mono small">{usd(r.price)}</td>
                    <td className="r mono small">{usd(r.qty * r.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="tiny dim" style={{ marginBottom: 0 }}>Only tokens in the Open Candle list are shown. Your wallet may hold others.</p>
        </div>
        <div className="card">
          <div className="card-head"><h3>{t("real_history")}</h3></div>
          {!hist.length ? <div className="empty">{t("nothing_yet")}</div> : (
            <table className="t">
              <tbody>
                {hist.map((h) => (
                  <tr key={h.signature}>
                    <td className="mono tiny muted">{new Date(Number(h.created_at)).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="small">{num(Number(h.in_amount))} {h.input_symbol} → {num(Number(h.out_amount))} {h.output_symbol}</td>
                    <td className="r mono small">{usd(Number(h.usd))}</td>
                    <td className="r"><a className="link tiny" href={`https://solscan.io/tx/${h.signature}`} target="_blank" rel="noreferrer">↗</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
