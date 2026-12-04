import { NextResponse } from "next/server";
import { simplePrices } from "@/lib/market";
import { realHandle } from "../../_h";
export const dynamic = "force-dynamic";
export const GET = () => realHandle(async () => NextResponse.json({ prices: await simplePrices(["solana", "bitcoin", "ethereum"]) }));
