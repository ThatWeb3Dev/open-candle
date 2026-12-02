"use client";
import Link from "next/link";
import { useApp, usd, pct, dir } from "@/components/app";
import { DICTS, LANGS } from "@/lib/i18n";

export default function Home() {
  const { t, me, setAuthOpen, assets, lang, setLang } = useApp();
  const tick = assets.slice(0, 24);
  return (
    <>
      <section className="hero">
        <div className="hero-img" aria-hidden />
        <div className="hero-fade" aria-hidden />
        <div className="hero-copy">
          <p className="eyebrow">Open Candle · Solana · Demo</p>
          <h1>{t("hero_title")}</h1>
          <p className="lead">{t("hero_sub")}</p>
          <p className="motto">{t("hero_motto")}</p>
          <div className="cta">
            {me ? (
              <Link href="/trade" className="btn">{t("nav_trade")} →</Link>
            ) : (
              <button className="btn" onClick={() => setAuthOpen("signup")}>{t("start")} →</button>
            )}
            <Link href="/pulse" className="btn ghost">{t("nav_pulse")}</Link>
          </div>
          <p className="small dim" style={{ marginTop: 18 }}>{t("hero_points")}</p>
          <a href="#languages" className="lang-teaser">
            <span className="lt-dot" />
            {t("lang_title")} · <span className="mono">हिन्दी · தமிழ் · বাংলা · 中文 · +10</span>
          </a>
        </div>
      </section>
      {tick.length > 0 && (
        <div className="ticker" aria-label={t("live_prices")}>
          <div className="ticker-in">
            {[...tick, ...tick].map((a, i) => (
              <Link key={i} href={`/trade?c=${a.id}`}>
                <span>
                  <span className="small muted">{a.symbol}</span>
                  <span className="mono small">{usd(a.price)}</span>
                  <span className={`mono tiny ${dir(a.change24h)}`}>{pct(a.change24h)}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
      <section className="langs" id="languages">
        <div className="langs-head">
          <p className="eyebrow">{LANGS.length} languages</p>
          <h2>{t("lang_title")}</h2>
          <p className="muted">{t("lang_sub")}</p>
        </div>
        <div className="lang-grid">
          {LANGS.map((l) => (
            <button key={l.code} className={`lang-card ${lang === l.code ? "on" : ""}`} onClick={() => setLang(l.code)}>
              <span className="lc-top">
                <span className="lc-name">{l.label}</span>
                <span className="lc-en">{l.en}</span>
              </span>
              <span className="lc-line">{DICTS[l.code].hero_title ?? DICTS.en.hero_title}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="features">
        <div>
          <span className="pill">01</span>
          <h3>{t("spot")} + {t("futures")}</h3>
          <p>{t("learn_spot")}</p>
        </div>
        <div>
          <span className="pill">02</span>
          <h3>{t("predict_title")}</h3>
          <p>{t("learn_predict")}</p>
        </div>
        <div>
          <span className="pill">03</span>
          <h3>{t("pulse_title")}</h3>
          <p>{t("fear_greed")} · {t("staking")} · {t("whales")} · {t("liq_map")}</p>
        </div>
        <div>
          <span className="pill">04</span>
          <h3>{t("leaders_title")}</h3>
          <p>{t("leaders_sub")}</p>
        </div>
      </section>
    </>
  );
}
