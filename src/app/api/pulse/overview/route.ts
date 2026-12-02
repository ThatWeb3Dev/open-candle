import { fearGreed, globalMarket, lstApys, nativeStakingApy } from "@/lib/pulse";
import { platformLiquidations } from "@/lib/engine";
import { handle, ok } from "@/lib/http";
export const dynamic = "force-dynamic";
const safe = <T,>(p: Promise<T>) => p.catch(() => null);
export const GET = () =>
  handle(async () => {
    const [global, fear, native, lst, liqs] = await Promise.all([
      safe(globalMarket()), safe(fearGreed()), safe(nativeStakingApy()), safe(lstApys()), safe(platformLiquidations()),
    ]);
    return ok({ global, fear, staking: { native, lst }, platformLiquidations: liqs, at: Date.now() });
  });
