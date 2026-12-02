"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./app";
import { createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";

type Candle = { time: number; open: number; high: number; low: number; close: number };

export function CandleChart({ id, tf, livePrice }: { id: string; tf: string; livePrice?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const last = useRef<Candle | null>(null);
  const [source, setSource] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const { theme } = useApp();

  // re-colour the chart from the CSS theme variables
  useEffect(() => {
    const c = chart.current, s = series.current;
    if (!c || !s) return;
    const v = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const up = v("--up"), down = v("--down"), line = v("--line"), row = v("--row"), muted = v("--muted"), sel = v("--sel");
    c.applyOptions({
      layout: { textColor: muted },
      grid: { vertLines: { color: row }, horzLines: { color: row } },
      rightPriceScale: { borderColor: line },
      timeScale: { borderColor: line },
      crosshair: { vertLine: { labelBackgroundColor: sel }, horzLine: { labelBackgroundColor: sel } },
    });
    s.applyOptions({ upColor: up, borderUpColor: up, wickUpColor: up, downColor: down, borderDownColor: down, wickDownColor: down });
  }, [theme, state]);

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: "#6b6a65", fontFamily: "var(--font-geist-mono), monospace", fontSize: 11 },
      grid: { vertLines: { color: "#111" }, horzLines: { color: "#111" } },
      rightPriceScale: { borderColor: "#1f1f1f" },
      timeScale: { borderColor: "#1f1f1f", timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: "#555", labelBackgroundColor: "#222" }, horzLine: { color: "#555", labelBackgroundColor: "#222" } },
    });
    const s = c.addCandlestickSeries({
      upColor: "#8fdcac", borderUpColor: "#8fdcac", wickUpColor: "#8fdcac",
      downColor: "#f4978e", borderDownColor: "#f4978e", wickDownColor: "#f4978e",
      priceFormat: { type: "price", precision: 6, minMove: 0.000001 },
    });
    chart.current = c;
    series.current = s;
    return () => { c.remove(); chart.current = null; series.current = null; };
  }, []);

  useEffect(() => {
    let alive = true;
    setState("loading");
    const load = async () => {
      try {
        const r = await fetch(`/api/candles?id=${id}&tf=${tf}`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        const j = await r.json();
        if (!alive || !series.current) return;
        const data: Candle[] = j.candles;
        const p = data[data.length - 1]?.close ?? 1;
        const precision = p >= 100 ? 2 : p >= 1 ? 4 : p >= 0.01 ? 5 : 8;
        series.current.applyOptions({ priceFormat: { type: "price", precision, minMove: Math.pow(10, -precision) } });
        series.current.setData(data.map((d) => ({ ...d, time: d.time as UTCTimestamp })));
        last.current = data[data.length - 1] ?? null;
        chart.current?.timeScale().fitContent();
        setSource(j.source);
        setState("ok");
      } catch {
        if (alive) setState("error");
      }
    };
    load();
    const i = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(i); };
  }, [id, tf]);

  // nudge the last candle with the live price between refreshes
  useEffect(() => {
    const l = last.current;
    if (!l || !livePrice || !series.current) return;
    const upd = { ...l, close: livePrice, high: Math.max(l.high, livePrice), low: Math.min(l.low, livePrice) };
    series.current.update({ ...upd, time: upd.time as UTCTimestamp });
    last.current = upd;
  }, [livePrice]);

  return (
    <div style={{ position: "relative" }}>
      <div ref={el} className="chart" />
      {state !== "ok" && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }} className="muted small">
          {state === "loading" ? "Loading chart…" : "Chart data unavailable"}
        </div>
      )}
      <div className="chart-foot tiny dim mono">
        <span>{source}</span>
        <a className="attr" href="https://www.coingecko.com?utm_source=open-candle&utm_medium=referral" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
      </div>
    </div>
  );
}

export function Spark({ data, w = 80, h = 24 }: { data: number[]; w?: number; h?: number }) {
  if (!data || data.length < 2) return <svg width={w} height={h} />;
  const min = Math.min(...data), max = Math.max(...data);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * h}`).join(" ");
  const up = data[data.length - 1] >= data[0];
  return (
    <svg width={w} height={h} aria-hidden>
      <polyline points={pts} fill="none" stroke={up ? "#8fdcac" : "#f4978e"} strokeWidth="1.2" />
    </svg>
  );
}
