"use client";
import { useEffect, useState } from "react";
import { useApp, usd, pct, dir } from "@/components/app";
import { Attribution } from "@/components/shell";

type Row = { username: string; equity: number; pnl: number; pnlPct: number; days: number };

export default function Leaders() {
  const { t, me } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    const load = () => fetch("/api/leaderboard", { cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j.rows ?? [])).catch(() => setRows([]));
    load();
    const i = setInterval(load, 30_000);
    return () => clearInterval(i);
  }, []);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Top 20</p>
          <h1>{t("leaders_title")}</h1>
          <p className="muted" style={{ marginTop: 8 }}>{t("leaders_sub")}</p>
        </div>
        <Attribution />
      </div>
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="t">
          <thead>
            <tr><th style={{ width: 50 }}>{t("rank")}</th><th>{t("trader")}</th><th className="r">{t("pnl")}</th><th className="r">{t("pnl")} %</th><th className="r">{t("equity")}</th><th className="r">{t("days")}</th></tr>
          </thead>
          <tbody>
            {rows?.map((r, i) => (
              <tr key={r.username} className={me?.username === r.username ? "sel" : ""}>
                <td className="mono muted">{String(i + 1).padStart(2, "0")}</td>
                <td>{r.username}</td>
                <td className={`r mono ${dir(r.pnl)}`}>{usd(r.pnl, { sign: true })}</td>
                <td className={`r mono ${dir(r.pnlPct)}`}>{pct(r.pnlPct)}</td>
                <td className="r mono">{usd(r.equity)}</td>
                <td className="r mono">{r.days}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && !rows.length && <div className="empty">{t("nothing_yet")}</div>}
        {!rows && <div className="empty">{t("loading")}</div>}
      </div>
      <p className="tiny dim" style={{ marginTop: 12 }}>Equity is marked to live CoinGecko prices. Days trading counts from each trader&apos;s first order.</p>
    </div>
  );
}
