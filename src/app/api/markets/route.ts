import { getUniverse } from "@/lib/market";
import { handle, ok } from "@/lib/http";
export const dynamic = "force-dynamic";
export const GET = () => handle(async () => ok({ assets: await getUniverse(), at: Date.now() }));
