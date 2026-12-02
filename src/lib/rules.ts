// Shared by server (execution) and client (order preview) so the numbers always match.
export const RULES = {
  startingCash: 1000,
  spotFee: 0.001, // 0.10% taker
  perpFee: 0.0005, // 0.05% of notional on open and on close
  maintenanceMargin: 0.005, // 0.5%
  maxLeverage: 20,
  minOrder: 1,
  predictionMs: 5 * 60_000,
  predictionPayout: 1.9, // win returns 1.9x stake
  predictionMaxStake: 100,
  impactFactor: 5, // est. price impact = 5 x (order notional / 24h volume), capped at 3%
  impactCap: 0.03,
};


export function priceImpact(notional: number, volume24h: number) {
  if (!volume24h) return RULES.impactCap;
  return Math.min(RULES.impactCap, (RULES.impactFactor * notional) / volume24h);
}

export function liquidationPrice(side: "long" | "short", entry: number, leverage: number) {
  const mmr = RULES.maintenanceMargin;
  return side === "long" ? entry * (1 - 1 / leverage + mmr) : entry * (1 + 1 / leverage - mmr);
}

