import "server-only";
import { NextResponse } from "next/server";
import { RealError } from "@/lib/jup";

export function realHandle(fn: () => Promise<Response>) {
  return fn().catch((e) => {
    if (e instanceof RealError) return NextResponse.json({ error: e.message, detail: e.detail ?? undefined }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "real_unavailable" }, { status: 502 });
  });
}
