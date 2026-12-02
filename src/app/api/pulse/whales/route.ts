import { whaleFlow } from "@/lib/pulse";
import { handle, ok } from "@/lib/http";
export const dynamic = "force-dynamic";
export const GET = () => handle(async () => ok(await whaleFlow()));
