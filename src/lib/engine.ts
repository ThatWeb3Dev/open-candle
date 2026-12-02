import "server-only";
import type { Transaction } from "@libsql/client";
import { ready } from "./db";
import { getUniverse, priceAt, type Asset } from "./market";
import { RULES, priceImpact, liquidationPrice } from "./rules";

export { RULES, priceImpact, liquidationPrice };

export class TradeError extends Error {}

const now = () => Date.now();

async function prices(): Promise<Map<string, Asset>> {
  const u = await getUniverse();
  return new Map(u.map((a) => [a.id, a]));
}

async function tx<T>(fn: (t: Transaction) => Promise<T>): Promise<T> {
  const c = await ready();
  const t = await c.transaction("write");
  try {
    const r = await fn(t);
    await t.commit();
    return r;
  } catch (e) {
    await t.rollback().catch(() => {});
    throw e;
  } finally {
    t.close();
  }
}

async function debit(t: Transaction, userId: number, amount: number) {
  const r = await t.execute({
    sql: "UPDATE users SET cash = cash - ?, first_trade_at = COALESCE(first_trade_at, ?) WHERE id = ? AND cash >= ? - 1e-9",
    args: [amount, now(), userId, amount],
  });
  if (r.rowsAffected !== 1) throw new TradeError("insufficient_cash");
}

async function credit(t: Transaction, userId: number, amount: number) {
  await t.execute({ sql: "UPDATE users SET cash = cash + ? WHERE id = ?", args: [amount, userId] });
}

async function logTrade(t: Transaction, userId: number, kind: string, coin: string, side: string, qty: number, price: number, notional: number, fee: number, pnl: number | null) {
  await t.execute({
    sql: "INSERT INTO trades (user_id, kind, coin_id, side, qty, price, notional, fee, pnl, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    args: [userId, kind, coin, side, qty, price, notional, fee, pnl, now()],
  });
}

/* ---------------- Settlement: liquidations + prediction rounds ---------------- */

export async function settle(map?: Map<string, Asset>) {
  const c = await ready();
  const px = map ?? (await prices());
  const open = await c.execute("SELECT id, user_id, coin_id, side, qty, liq_price, margin FROM perps WHERE status = 'open'");
  for (const r of open.rows) {
    const a = px.get(String(r.coin_id));
    if (!a) continue;
    const liq = Number(r.liq_price);
    const hit = r.side === "long" ? a.price <= liq : a.price >= liq;
    if (!hit) continue;
    await tx(async (t) => {
      const u = await t.execute({
        sql: "UPDATE perps SET status='liquidated', close_price=?, closed_at=?, pnl=? WHERE id=? AND status='open'",
        args: [liq, now(), -Number(r.margin), r.id],
      });
      if (u.rowsAffected === 1)
        await logTrade(t, Number(r.user_id), "liquidation", String(r.coin_id), String(r.side), Number(r.qty), liq, Number(r.qty) * liq, 0, -Number(r.margin));
    });
  }

  const due = await c.execute({ sql: "SELECT * FROM predictions WHERE status='open' AND end_at <= ?", args: [now()] });
  for (const r of due.rows) {
    const endAt = Number(r.end_at);
    let end: number | null = null;
    const live = px.get(String(r.coin_id));
    if (live && now() - endAt < 90_000) end = live.price;
    else end = await priceAt(String(r.coin_id), endAt).catch(() => null);
    if (end == null && now() - endAt < 24 * 3600_000) continue;
    const start = Number(r.start_price);
    const stake = Number(r.stake);
    let status = "push";
    let payout = stake;
    if (end != null && end !== start) {
      const up = end > start;
      const won = (r.direction === "up") === up;
      status = won ? "won" : "lost";
      payout = won ? stake * RULES.predictionPayout : 0;
    }
    await tx(async (t) => {
      const u = await t.execute({
        sql: "UPDATE predictions SET status=?, end_price=?, payout=? WHERE id=? AND status='open'",
        args: [status, end, payout, r.id],
      });
      if (u.rowsAffected === 1 && payout > 0) await credit(t, Number(r.user_id), payout);
    });
  }
}

/* ---------------- Spot ---------------- */

export async function spotOrder(userId: number, coinId: string, side: "buy" | "sell", usd: number) {
  const a = (await prices()).get(coinId);
  if (!a) throw new TradeError("unknown_asset");
  if (!(usd >= RULES.minOrder)) throw new TradeError("min_order");
  const impact = priceImpact(usd, a.volume24h);
  return tx(async (t) => {
    if (side === "buy") {
      const fill = a.price * (1 + impact);
      const fee = usd * RULES.spotFee;
      const qty = (usd - fee) / fill;
      await debit(t, userId, usd);
      const cur = await t.execute({ sql: "SELECT qty, avg_cost FROM spot WHERE user_id=? AND coin_id=?", args: [userId, coinId] });
      const q0 = Number(cur.rows[0]?.qty ?? 0);
      const c0 = Number(cur.rows[0]?.avg_cost ?? 0);
      // avg cost includes the fee, so PnL shown later is net of fees
      const avg = (q0 * c0 + usd) / (q0 + qty);
      await t.execute({
        sql: "INSERT INTO spot (user_id, coin_id, qty, avg_cost) VALUES (?,?,?,?) ON CONFLICT(user_id, coin_id) DO UPDATE SET qty=excluded.qty, avg_cost=excluded.avg_cost",
        args: [userId, coinId, q0 + qty, avg],
      });
      await logTrade(t, userId, "spot", coinId, "buy", qty, fill, usd, fee, null);
      return { qty, fill, fee, impact };
    }
    const cur = await t.execute({ sql: "SELECT qty, avg_cost FROM spot WHERE user_id=? AND coin_id=?", args: [userId, coinId] });
    const held = Number(cur.rows[0]?.qty ?? 0);
    const avg = Number(cur.rows[0]?.avg_cost ?? 0);
    const fill = a.price * (1 - impact);
    let qty = usd / fill;
    if (qty > held * 0.9999) qty = held; // sell all
    if (qty <= 0) throw new TradeError("no_position");
    const gross = qty * fill;
    const fee = gross * RULES.spotFee;
    const pnl = gross - fee - qty * avg;
    const left = held - qty;
    if (left <= 1e-12) await t.execute({ sql: "DELETE FROM spot WHERE user_id=? AND coin_id=?", args: [userId, coinId] });
    else await t.execute({ sql: "UPDATE spot SET qty=? WHERE user_id=? AND coin_id=?", args: [left, userId, coinId] });
    await credit(t, userId, gross - fee);
    await logTrade(t, userId, "spot", coinId, "sell", qty, fill, gross, fee, pnl);
    return { qty, fill, fee, impact, pnl };
  });
}

/* ---------------- Perpetual futures (paper, isolated margin) ---------------- */

export async function openPerp(userId: number, coinId: string, side: "long" | "short", margin: number, leverage: number) {
  const a = (await prices()).get(coinId);
  if (!a || !a.perp) throw new TradeError("no_perp");
  if (!(margin >= RULES.minOrder)) throw new TradeError("min_order");
  if (!(leverage >= 1 && leverage <= RULES.maxLeverage)) throw new TradeError("bad_leverage");
  const notional = margin * leverage;
  const impact = priceImpact(notional, a.volume24h);
  const entry = side === "long" ? a.price * (1 + impact) : a.price * (1 - impact);
  const fee = notional * RULES.perpFee;
  const qty = notional / entry;
  const liq = liquidationPrice(side, entry, leverage);
  return tx(async (t) => {
    await debit(t, userId, margin + fee);
    await t.execute({
      sql: "INSERT INTO perps (user_id, coin_id, side, qty, entry, leverage, margin, liq_price, opened_at) VALUES (?,?,?,?,?,?,?,?,?)",
      args: [userId, coinId, side, qty, entry, leverage, margin, liq, now()],
    });
    await logTrade(t, userId, "perp_open", coinId, side, qty, entry, notional, fee, null);
    return { entry, qty, fee, liq, notional, impact };
  });
}

export async function closePerp(userId: number, positionId: number) {
  const px = await prices();
  await settle(px);
  const c = await ready();
  const r = await c.execute({ sql: "SELECT * FROM perps WHERE id=? AND user_id=? AND status='open'", args: [positionId, userId] });
  const p = r.rows[0];
  if (!p) throw new TradeError("no_position");
  const a = px.get(String(p.coin_id));
  if (!a) throw new TradeError("unknown_asset");
  const qty = Number(p.qty);
  const impact = priceImpact(qty * a.price, a.volume24h);
  const exit = p.side === "long" ? a.price * (1 - impact) : a.price * (1 + impact);
  const raw = p.side === "long" ? qty * (exit - Number(p.entry)) : qty * (Number(p.entry) - exit);
  const fee = qty * exit * RULES.perpFee;
  const pnl = Math.max(raw, -Number(p.margin)) - fee;
  const back = Math.max(0, Number(p.margin) + pnl);
  return tx(async (t) => {
    const u = await t.execute({
      sql: "UPDATE perps SET status='closed', close_price=?, closed_at=?, pnl=? WHERE id=? AND status='open'",
      args: [exit, now(), pnl, positionId],
    });
    if (u.rowsAffected !== 1) throw new TradeError("no_position");
    await credit(t, userId, back);
    await logTrade(t, userId, "perp_close", String(p.coin_id), String(p.side), qty, exit, qty * exit, fee, pnl);
    return { exit, pnl, fee };
  });
}

/* ---------------- 5-minute predictions ---------------- */

export async function predict(userId: number, coinId: string, direction: "up" | "down", stake: number) {
  const a = (await prices()).get(coinId);
  if (!a) throw new TradeError("unknown_asset");
  if (!(stake >= RULES.minOrder && stake <= RULES.predictionMaxStake)) throw new TradeError("bad_stake");
  const start = now();
  return tx(async (t) => {
    await debit(t, userId, stake);
    await t.execute({
      sql: "INSERT INTO predictions (user_id, coin_id, direction, stake, start_price, start_at, end_at) VALUES (?,?,?,?,?,?,?)",
      args: [userId, coinId, direction, stake, a.price, start, start + RULES.predictionMs],
    });
    return { startPrice: a.price, endAt: start + RULES.predictionMs };
  });
}

/* ---------------- Account + leaderboard ---------------- */

export async function account(userId: number) {
  const px = await prices();
  await settle(px);
  const c = await ready();
  const [u, spot, perps, preds, trades] = await Promise.all([
    c.execute({ sql: "SELECT username, cash, wallet, created_at, first_trade_at FROM users WHERE id=?", args: [userId] }),
    c.execute({ sql: "SELECT coin_id, qty, avg_cost FROM spot WHERE user_id=?", args: [userId] }),
    c.execute({ sql: "SELECT * FROM perps WHERE user_id=? AND (status='open' OR closed_at > ?) ORDER BY opened_at DESC LIMIT 50", args: [userId, now() - 7 * 86400_000] }),
    c.execute({ sql: "SELECT * FROM predictions WHERE user_id=? ORDER BY start_at DESC LIMIT 30", args: [userId] }),
    c.execute({ sql: "SELECT * FROM trades WHERE user_id=? ORDER BY created_at DESC LIMIT 50", args: [userId] }),
  ]);
  const user = u.rows[0];
  const cash = Number(user.cash);
  const holdings = spot.rows.map((r) => {
    const a = px.get(String(r.coin_id));
    const qty = Number(r.qty);
    const price = a?.price ?? Number(r.avg_cost);
    const value = qty * price;
    const cost = qty * Number(r.avg_cost);
    return { coinId: String(r.coin_id), symbol: a?.symbol ?? String(r.coin_id), image: a?.image ?? "", qty, avgCost: Number(r.avg_cost), price, value, pnl: value - cost, pnlPct: cost ? ((value - cost) / cost) * 100 : 0 };
  });
  const positions = perps.rows.map((r) => {
    const a = px.get(String(r.coin_id));
    const open = r.status === "open";
    const mark = a?.price ?? Number(r.entry);
    const qty = Number(r.qty);
    const upnl = open ? (r.side === "long" ? qty * (mark - Number(r.entry)) : qty * (Number(r.entry) - mark)) : Number(r.pnl);
    return {
      id: Number(r.id), coinId: String(r.coin_id), symbol: a?.symbol ?? String(r.coin_id), side: String(r.side), qty,
      entry: Number(r.entry), mark, leverage: Number(r.leverage), margin: Number(r.margin), liq: Number(r.liq_price),
      status: String(r.status), pnl: upnl, closePrice: r.close_price == null ? null : Number(r.close_price),
      distanceToLiq: open ? (Math.abs(mark - Number(r.liq_price)) / mark) * 100 : null,
    };
  });
  const predictions = preds.rows.map((r) => ({
    id: Number(r.id), coinId: String(r.coin_id), symbol: px.get(String(r.coin_id))?.symbol ?? String(r.coin_id),
    direction: String(r.direction), stake: Number(r.stake), startPrice: Number(r.start_price), startAt: Number(r.start_at),
    endAt: Number(r.end_at), status: String(r.status), endPrice: r.end_price == null ? null : Number(r.end_price),
    payout: r.payout == null ? null : Number(r.payout), livePrice: px.get(String(r.coin_id))?.price ?? null,
  }));
  const spotValue = holdings.reduce((s, h) => s + h.value, 0);
  const perpValue = positions.filter((p) => p.status === "open").reduce((s, p) => s + Math.max(0, p.margin + p.pnl), 0);
  const predValue = predictions.filter((p) => p.status === "open").reduce((s, p) => s + p.stake, 0);
  const equity = cash + spotValue + perpValue + predValue;
  return {
    username: String(user.username),
    wallet: user.wallet ? String(user.wallet) : null,
    createdAt: Number(user.created_at),
    firstTradeAt: user.first_trade_at == null ? null : Number(user.first_trade_at),
    cash, spotValue, perpValue, predValue, equity,
    pnl: equity - RULES.startingCash,
    pnlPct: ((equity - RULES.startingCash) / RULES.startingCash) * 100,
    holdings, positions, predictions,
    trades: trades.rows.map((r) => ({
      id: Number(r.id), kind: String(r.kind), coinId: String(r.coin_id), symbol: px.get(String(r.coin_id))?.symbol ?? String(r.coin_id),
      side: String(r.side), qty: Number(r.qty), price: Number(r.price), notional: Number(r.notional), fee: Number(r.fee),
      pnl: r.pnl == null ? null : Number(r.pnl), at: Number(r.created_at),
    })),
  };
}

export async function leaderboard() {
  const px = await prices();
  await settle(px);
  const c = await ready();
  const [users, spot, perps, preds] = await Promise.all([
    c.execute("SELECT id, username, cash, wallet, first_trade_at FROM users WHERE first_trade_at IS NOT NULL"),
    c.execute("SELECT user_id, coin_id, qty, avg_cost FROM spot"),
    c.execute("SELECT user_id, coin_id, side, qty, entry, margin FROM perps WHERE status='open'"),
    c.execute("SELECT user_id, SUM(stake) AS s FROM predictions WHERE status='open' GROUP BY user_id"),
  ]);
  const eq = new Map<number, number>();
  for (const u of users.rows) eq.set(Number(u.id), Number(u.cash));
  const add = (id: number, v: number) => eq.has(id) && eq.set(id, eq.get(id)! + v);
  for (const r of spot.rows) add(Number(r.user_id), Number(r.qty) * (px.get(String(r.coin_id))?.price ?? Number(r.avg_cost)));
  for (const r of perps.rows) {
    const mark = px.get(String(r.coin_id))?.price ?? Number(r.entry);
    const u = r.side === "long" ? Number(r.qty) * (mark - Number(r.entry)) : Number(r.qty) * (Number(r.entry) - mark);
    add(Number(r.user_id), Math.max(0, Number(r.margin) + u));
  }
  for (const r of preds.rows) add(Number(r.user_id), Number(r.s));
  const day = 86400_000;
  return users.rows
    .map((u) => {
      const equity = eq.get(Number(u.id))!;
      return {
        username: String(u.username),
        equity,
        pnl: equity - RULES.startingCash,
        pnlPct: ((equity - RULES.startingCash) / RULES.startingCash) * 100,
        days: Math.floor((Date.now() - Number(u.first_trade_at)) / day) + 1,
      };
    })
    .sort((a, b) => b.pnl - a.pnl)
    .slice(0, 20);
}

export async function platformLiquidations(hours = 24) {
  const c = await ready();
  const r = await c.execute({
    sql: "SELECT coin_id, side, COUNT(*) AS n, SUM(qty * close_price) AS notional FROM perps WHERE status='liquidated' AND closed_at > ? GROUP BY coin_id, side",
    args: [Date.now() - hours * 3600_000],
  });
  return r.rows.map((x) => ({ coinId: String(x.coin_id), side: String(x.side), count: Number(x.n), notional: Number(x.notional) }));
}
