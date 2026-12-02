"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DICTS, type Lang, type TKey } from "@/lib/i18n";
import { connectPhantom, disconnectPhantom, phantom } from "./wallet";

export type Asset = {
  id: string; symbol: string; name: string; image: string; price: number;
  change1h: number | null; change24h: number | null; change7d: number | null;
  volume24h: number; marketCap: number; rank: number | null; sparkline: number[];
  mint: string | null; perp: boolean; updatedAt: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Account = any;

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: TKey, vars?: Record<string, string>) => string;
  me: Account | null;
  meLoaded: boolean;
  refreshMe: () => Promise<void>;
  assets: Asset[];
  assetsAt: number;
  authOpen: "login" | "signup" | null;
  setAuthOpen: (v: "login" | "signup" | null) => void;
  realOpen: boolean;
  theme: "dark" | "light";
  mode: "demo" | "real";
  setMode: (m: "demo" | "real") => void;
  wallet: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  toggleTheme: () => void;
  setRealOpen: (v: boolean) => void;
};

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppCtx)!;

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  const [me, setMe] = useState<Account | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetsAt, setAssetsAt] = useState(0);
  const [authOpen, setAuthOpen] = useState<"login" | "signup" | null>(null);
  const [realOpen, setRealOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [mode, setModeState] = useState<"demo" | "real">("demo");
  const [wallet, setWallet] = useState<string | null>(null);
  useEffect(() => {
    let m: string | null = null;
    try { m = localStorage.getItem("oc_mode"); } catch {}
    if (m === "real") {
      setModeState("real");
      connectPhantom(true).then((w) => w && setWallet(w));
    }
    const p = phantom();
    p?.on?.("accountChanged", (pk) => setWallet(pk ? String(pk) : null));
    p?.on?.("disconnect", () => setWallet(null));
  }, []);
  const setMode = useCallback((m: "demo" | "real") => {
    setModeState(m);
    try { localStorage.setItem("oc_mode", m); } catch {}
  }, []);
  const connect = useCallback(async () => {
    const w = await connectPhantom();
    if (w) setWallet(w);
    return w;
  }, []);
  const disconnect = useCallback(async () => {
    await disconnectPhantom();
    setWallet(null);
  }, []);
  useEffect(() => {
    const cur = document.documentElement.dataset.theme;
    if (cur === "dark") setTheme("dark");
  }, []);
  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const n = t === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = n;
      try { localStorage.setItem("oc_theme", n); } catch {}
      return n;
    });
  }, []);

  useEffect(() => {
    try {
      const l = localStorage.getItem("oc_lang") as Lang | null;
      if (l && DICTS[l]) setLangState(l);
    } catch {}
  }, []);
  const setLang = (l: Lang) => {
    setLangState(l);
    try { localStorage.setItem("oc_lang", l); } catch {}
    document.documentElement.lang = l;
  };

  const t = useCallback(
    (k: TKey, vars?: Record<string, string>) => {
      let s = DICTS[lang][k] ?? DICTS.en[k];
      if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, b);
      return s;
    },
    [lang]
  );

  const refreshMe = useCallback(async () => {
    try {
      const r = await fetch("/api/me", { cache: "no-store" });
      const j = await r.json();
      setMe(j.user ?? null);
    } catch {}
    setMeLoaded(true);
  }, []);

  useEffect(() => {
    refreshMe();
    const i = setInterval(refreshMe, 20_000);
    return () => clearInterval(i);
  }, [refreshMe]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/markets", { cache: "no-store" });
        const j = await r.json();
        if (alive && j.assets) { setAssets(j.assets); setAssetsAt(j.at); }
      } catch {}
    };
    load();
    const i = setInterval(load, 15_000);
    return () => { alive = false; clearInterval(i); };
  }, []);

  const v = useMemo(
    () => ({ lang, setLang, t, me, meLoaded, refreshMe, assets, assetsAt, authOpen, setAuthOpen, realOpen, setRealOpen, theme, toggleTheme, mode, setMode, wallet, connect, disconnect }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, t, me, meLoaded, refreshMe, assets, assetsAt, authOpen, realOpen, theme, toggleTheme, mode, wallet]
  );
  return <AppCtx.Provider value={v}>{children}</AppCtx.Provider>;
}

/* ---------- formatting ---------- */
export function usd(n: number | null | undefined, opts: { sign?: boolean; compact?: boolean } = {}) {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  let s: string;
  if (opts.compact && abs >= 1e3) {
    s = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(abs);
  } else {
    const d = abs >= 1000 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs >= 0.0001 ? 6 : 8;
    s = abs.toLocaleString("en-US", { minimumFractionDigits: abs >= 1 ? 2 : Math.min(d, 4), maximumFractionDigits: d });
  }
  const sign = n < 0 ? "−" : opts.sign && n > 0 ? "+" : "";
  return `${sign}$${s}`;
}
export function pct(n: number | null | undefined, digits = 2) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
}
export function num(n: number, digits = 4) {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  return n.toLocaleString("en-US", { maximumFractionDigits: abs >= 1000 ? 2 : abs >= 1 ? digits : 8 });
}
export const dir = (n: number | null | undefined) => (n == null ? "" : n > 0 ? "up" : n < 0 ? "down" : "");
