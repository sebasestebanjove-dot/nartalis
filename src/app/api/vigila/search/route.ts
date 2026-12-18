import { NextRequest, NextResponse } from "next/server";
import { searchVigila } from "@/lib/vigila-search";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q");
  const result = await searchVigila(q);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({
    ok: true,
    q: result.q,
    mode: result.mode,
    results: result.results,
  });
}
