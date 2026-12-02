import { NextResponse } from "next/server";
import { quote } from "@/lib/jup";
import { realHandle } from "../_h";
export const dynamic = "force-dynamic";
export const GET = (req: Request) =>
  realHandle(async () => {
    const u = new URL(req.url).searchParams;
    return NextResponse.json(await quote(u.get("inputMint") || "", u.get("outputMint") || "", u.get("amount") || ""));
  });
