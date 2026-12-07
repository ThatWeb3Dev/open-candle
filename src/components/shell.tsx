"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LANGS, type Lang } from "@/lib/i18n";
import { useApp, usd, pct, dir } from "./app";

export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="Open Candle">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo-mark on-dark" src="/logo-light-on-dark.png" alt="" width={24} height={24} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo-mark on-light" src="/logo-dark-on-light.png" alt="" width={24} height={24} />
      <span>open candle</span>
    </Link>
  );
}

export function Header() {
  const { t, me, setAuthOpen, lang, setLang, setRealOpen, theme, toggleTheme, mode, setMode, wallet, connect, disconnect } = useApp();
  const path = usePathname();
  const router = useRouter();
  const nav = [
    ["/trade", t("nav_trade")],
    ["/predict", t("nav_predict")],
    ["/pulse", t("nav_pulse")],
    ["/leaders", t("nav_leaders")],
    ["/portfolio", t("nav_portfolio")],
    ["/vision", t("nav_vision")],
  ] as const;
  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    location.href = "/";
  };
  return (
    <header className="header">
      <div className="header-in">
        <Logo />
        <nav className="nav">
          {nav.map(([href, label]) => (
            <Link key={href} href={href} className={path.startsWith(href) ? "active" : ""}>{label}</Link>
          ))}
        </nav>
        <div className="header-right">
          <div className="mode" role="group" aria-label="mode">
            <button className={mode === "demo" ? "on" : ""} onClick={() => setMode("demo")}>{t("demo")}</button>
            <button className={mode === "real" ? "on real" : ""} onClick={() => (mode === "real" ? null : setRealOpen(true))}>{t("real")}</button>
          </div>
          <a className="theme-btn" href={X_URL} target="_blank" rel="noreferrer" aria-label="Open Candle on X" title="Follow @UseOpenCandle"><XIcon /></a>
          <button className="theme-btn" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"}>
            {theme === "dark" ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
            )}
          </button>
          <select className="lang" value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          {mode === "real" ? (
            wallet ? (
              <>
                <a className="equity" href={`https://solscan.io/account/${wallet}`} target="_blank" rel="noreferrer" title={wallet}>
                  <span className="lt-dot" />
                  <span className="mono">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>
                </a>
                <button className="btn ghost sm" onClick={disconnect}>{t("disconnect")}</button>
              </>
            ) : (
              <button className="btn sm" onClick={() => connect()}>{t("connect_phantom")}</button>
            )
          ) : me ? (
            <>
              <button className="equity" onClick={() => router.push("/portfolio")} title={t("equity")}>
                <span className="muted">{me.username}</span>
                <span className="mono">{usd(me.equity)}</span>
                <span className={`mono small ${dir(me.pnl)}`}>{pct(me.pnlPct)}</span>
              </button>
              <button className="btn ghost sm" onClick={logout}>{t("logout")}</button>
            </>
          ) : (
            <>
              <button className="btn ghost sm" onClick={() => setAuthOpen("login")}>{t("login")}</button>
              <button className="btn sm" onClick={() => setAuthOpen("signup")}>{t("start")}</button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function AuthModal() {
  const { t, authOpen, setAuthOpen, refreshMe } = useApp();
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!authOpen) return null;
  const signup = authOpen === "signup";
  const msg: Record<string, string> = {
    bad_username: "Username: 3–20 letters, numbers or _",
    bad_password: "Password: at least 6 characters",
    username_taken: "That username is taken",
    bad_login: "Wrong username or password",
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch(`/api/auth/${signup ? "register" : "login"}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: u.trim(), password: p }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(msg[j.error] ?? t("error"));
    await refreshMe();
    setAuthOpen(null);
    setP("");
  };
  return (
    <div className="modal-bg" onClick={() => setAuthOpen(null)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{signup ? t("signup") : t("login")}</h2>
        <p className="muted small">{t("auth_note")}</p>
        <label>{t("username")}<input autoFocus value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" /></label>
        <label>{t("password")}<input type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete={signup ? "new-password" : "current-password"} /></label>
        {err && <p className="err small">{err}</p>}
        <button className="btn full" disabled={busy}>{busy ? "…" : signup ? t("start") : t("login")}</button>
        <p className="small muted center">
          {signup ? t("have_account") : t("no_account")}{" "}
          <button type="button" className="link" onClick={() => { setErr(""); setAuthOpen(signup ? "login" : "signup"); }}>
            {signup ? t("login") : t("signup")}
          </button>
        </p>
      </form>
    </div>
  );
}

export function EarlyAccess({ compact = false }: { compact?: boolean }) {
  const { t, lang } = useApp();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setState("error");
    setState("busy");
    const r = await fetch("/api/waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: email.trim(), lang }) });
    setState(r.ok ? "done" : "error");
  };
  if (state === "done") return <p className="small" style={{ margin: 0 }}>✓ {t("joined")}</p>;
  return (
    <form onSubmit={submit} className="field" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8 }}>
        <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); if (state === "error") setState("idle"); }} placeholder="you@example.com" autoComplete="email" style={{ flex: 1, minWidth: 0 }} />
        <button className={`btn ${compact ? "sm" : ""}`} disabled={state === "busy"}>{state === "busy" ? "…" : t("notify_me")}</button>
      </div>
      {state === "error" && <p className="err small" style={{ margin: 0 }}>{t("bad_email")}</p>}
    </form>
  );
}

export function ComingSoon({ text }: { text: string }) {
  const { t } = useApp();
  return (
    <div className="soon">
      <span className="pill">{t("coming_soon")}</span>
      <p className="muted small" style={{ margin: "10px 0 14px", lineHeight: 1.5 }}>{text}</p>
      <EarlyAccess compact />
    </div>
  );
}

export function RealModal() {
  const { t, realOpen, setRealOpen, connect, setMode } = useApp();
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!realOpen) return null;
  const close = () => { setRealOpen(false); setErr(false); };
  const go = async () => {
    setBusy(true);
    const w = await connect();
    setBusy(false);
    if (!w) return setErr(true);
    setMode("real");
    close();
  };
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <p className="eyebrow">{t("real_beta")}</p>
        <h2>{t("real_intro_title")}</h2>
        <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>{t("real_risk")}</p>
        {err && (
          <p className="err small" style={{ margin: 0 }}>
            {t("no_phantom")} <a className="link" href="https://phantom.com/download" target="_blank" rel="noreferrer">{t("get_phantom")}</a>
          </p>
        )}
        <button className="btn full" onClick={go} disabled={busy}>{busy ? "…" : t("real_ack")}</button>
        <button type="button" className="link small muted center" onClick={close}>{t("back_to_demo")}</button>
      </div>
    </div>
  );
}

const X_URL = "https://x.com/UseOpenCandle";
const XIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
  </svg>
);

export function Footer() {
  const { t } = useApp();
  return (
    <footer className="footer">
      <span>© Open Candle · Demo trading on Solana · Not financial advice</span>
      <span className="footer-links">
        <a href={X_URL} target="_blank" rel="noreferrer" className="x-link"><XIcon size={12} /> @UseOpenCandle</a>
        <a href="https://www.coingecko.com?utm_source=open-candle&utm_medium=referral" target="_blank" rel="noreferrer">{t("data_by")}</a>
      </span>
    </footer>
  );
}

export function Attribution() {
  const { t } = useApp();
  return (
    <a className="attr" href="https://www.coingecko.com?utm_source=open-candle&utm_medium=referral" target="_blank" rel="noreferrer">
      {t("data_by")}
    </a>
  );
}

export function MobileNav() {
  const { t } = useApp();
  const path = usePathname();
  const items = [["/trade", t("nav_trade")], ["/predict", t("nav_predict")], ["/pulse", t("nav_pulse")], ["/leaders", t("nav_leaders")], ["/portfolio", t("nav_portfolio")], ["/vision", t("nav_vision")]] as const;
  return (
    <nav className="mobile-nav">
      {items.map(([h, l]) => <Link key={h} href={h} className={path.startsWith(h) ? "active" : ""}>{l}</Link>)}
    </nav>
  );
}
