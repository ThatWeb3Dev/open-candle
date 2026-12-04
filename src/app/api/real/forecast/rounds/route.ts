import { NextResponse } from "next/server";
import { rounds } from "@/lib/forecast";
import { realHandle } from "../../_h";
export const preferredRegion = "bom1";
export const dynamic = "force-dynamic";
export const GET = () => realHandle(async () => NextResponse.json({ rounds: await rounds(), now: Date.now() }));
