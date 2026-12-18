import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticated, database } from "../../store";
import { readArchive } from "../../themes/archive";
import { maxPackage } from "../../themes/assets";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
const columns = "id,name,version,created,length(package) AS size";

async function handle(request: NextRequest) {
  if (request.headers.get("x-navigation") !== "1" ||
      ![null, "same-origin"].includes(request.headers.get("sec-fetch-site")))
    return json({ error: "请求来源无效" }, 403);
  if (!authenticated(request.cookies.get("nav_session")?.value))
    return json({ error: "请先登录管理员账户" }, 401);
  const db = database();
  const id = request.nextUrl.searchParams.get("id");
  if (request.method === "POST") {
    const size = Number(request.headers.get("content-length"));
    if (!Number.isSafeInteger(size) || size <= 0 || size > maxPackage)
      return json({ error: "请上传不超过 9 MiB 的主题包" }, 413);
    if (request.headers.get("content-type") !== "application/zip")
      return json({ error: "请上传 ZIP 主题包" }, 415);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length !== size) return json({ error: "文件大小不符" }, 400);
    const hash = createHash("sha256").update(bytes).digest("hex");
    const find = db.prepare("SELECT " + columns + " FROM themes WHERE id=?");
    const existing = find.get(hash);
    if (existing) return json(existing);
    let meta;
    try {
      meta = readArchive(bytes).meta;
    } catch {
      return json({ error: "主题包结构、清单或文件大小不符合规范" }, 400);
    }
    db.prepare("INSERT OR IGNORE INTO themes(id,name,version,created,package) VALUES(?,?,?,?,?)")
      .run(hash, meta.name.trim(), meta.apiVersion, Date.now(), bytes);
    return json(find.get(hash), 201);
  }
  if (request.method === "GET" && id === null)
    return json(db.prepare("SELECT " + columns + " FROM themes ORDER BY created DESC, id").all());
  if (!id || !/^[a-f0-9]{64}$/.test(id)) return json({ error: "主题编号无效" }, 400);
  if (request.method === "DELETE") {
    db.prepare("DELETE FROM themes WHERE id=?").run(id);
    return json({ id });
  }
  const row = db.prepare("SELECT package FROM themes WHERE id=?").get(id);
  if (!(row?.package instanceof Uint8Array)) return json({ error: "私有主题已不存在，请重新选择" }, 404);
  return new Response(row.package as Uint8Array<ArrayBuffer>, { headers: {
    ...headers, "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="theme-' + id.slice(0, 12) + '.zip"',
  } });
}

export { handle as GET, handle as POST, handle as DELETE };
