import { NextRequest, NextResponse } from "next/server";
import { authenticated, database } from "../../store";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const ids = [
    ...new Set(
      (request.nextUrl.searchParams.get("ids") ?? "")
        .split(",")
        .map(Number)
        .filter((id) => Number.isSafeInteger(id) && id > 0),
    ),
  ].slice(0, 20);
  const icons: Record<number, string> = {};
  if (ids.length) {
    const admin = authenticated(request.cookies.get("nav_session")?.value);
    const rows = database()
      .prepare(
        `SELECT id, icon FROM bookmarks
        WHERE id IN (${ids.map(() => "?").join(",")})
          AND icon IS NOT NULL
          AND access!='password'
          AND (? OR access!='private')`,
      )
      .all(...ids, Number(admin)) as { id: number; icon: string }[];
    for (const row of rows) icons[row.id] = row.icon;
  }
  return NextResponse.json({ icons }, { headers: { "Cache-Control": "no-store" } });
}
