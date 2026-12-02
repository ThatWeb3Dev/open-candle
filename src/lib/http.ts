import "server-only";
import { NextResponse } from "next/server";
import { TradeError } from "./engine";
import { CgError } from "./cg";

export function ok(data: unknown, init?: number) {
  return NextResponse.json(data, { status: init ?? 200 });
}
export function fail(code: string, status = 400) {
  return NextResponse.json({ error: code }, { status });
}
export function handle(fn: () => Promise<Response>) {
  return fn().catch((e) => {
    if (e instanceof TradeError) return fail(e.message, 400);
    if (e instanceof CgError) return fail("market_data_unavailable", 503);
    console.error(e);
    return fail("server_error", 500);
  });
}
