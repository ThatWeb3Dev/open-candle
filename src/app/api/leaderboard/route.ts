import { leaderboard } from "@/lib/engine";
import { handle, ok } from "@/lib/http";
export const dynamic = "force-dynamic";
export const GET = () => handle(async () => ok({ rows: await leaderboard(), at: Date.now() }));
