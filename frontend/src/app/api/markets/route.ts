import { NextResponse } from "next/server";
import { getMarketsList } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = getMarketsList();
    return NextResponse.json({ markets: rows });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json({ error: message, markets: [] }, { status: 503 });
  }
}
