"use client";
import Link from "next/link";
import { useApp } from "@/components/app";
import { VISION } from "@/lib/vision";

export default function VisionPage() {
  const { t, lang, me, setAuthOpen, setRealOpen } = useApp();
  const v = VISION[lang] ?? VISION.en;
  return (
    <div className="vision">
      <section className="v-hero">
        <p className="eyebrow">{v.eyebrow}</p>
        <h1>{v.title}</h1>
        <p className="v-intro">{v.intro}</p>
      </section>

      <section className="v-sections">
        {v.sections.map((s) => (
          <article key={s.k} className="v-sec">
            <span className="v-k mono">{s.k}</span>
            <div>
              <h2>{s.h}</h2>
              <p>{s.p}</p>
            </div>
          </article>
        ))}
      </section>

      <section className="v-principles">
        <p className="eyebrow">{v.principlesTitle}</p>
        <div className="v-grid">
          {v.principles.map((p, i) => (
            <div key={p.h} className="v-card">
              <span className="pill">{String(i + 1).padStart(2, "0")}</span>
              <h3>{p.h}</h3>
              <p>{p.p}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="v-close">
        <h2>{v.closing}</h2>
        <div className="cta">
          {me ? (
            <Link href="/trade" className="btn">{t("nav_trade")} →</Link>
          ) : (
            <button className="btn" onClick={() => setAuthOpen("signup")}>{t("start")} →</button>
          )}
          <button className="btn ghost" onClick={() => setRealOpen(true)}>{t("early_title")}</button>
        </div>
      </section>
    </div>
  );
}
