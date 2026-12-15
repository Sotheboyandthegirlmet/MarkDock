import { after, NextRequest, NextResponse } from "next/server";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { authenticated, board, database, digest } from "../store";
import { access, maxLogoSize, symbols } from "../model";
import { favicon } from "../favicon";

class Invalid extends Error {}
async function siteLogo(file: File) {
  check(file.size <= maxLogoSize, "Logo 不能超过 1 MiB");
  const bytes = Buffer.from(await file.arrayBuffer());
  const png = bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  check(png || jpeg || webp, "请上传 PNG、JPEG 或 WebP 图片");
  const { default: sharp } = await import("sharp");
  try {
    return await sharp(bytes, { limitInputPixels: 16_777_216 })
      .rotate()
      .resize(128, 128, { fit: "contain", background: "#00000000" })
      .png()
      .toBuffer();
  } catch {
    throw new Invalid("图片无法读取，请检查图片格式和尺寸");
  }
}

function check(test: unknown, message = "输入有误，请检查后再试"): asserts test {
  if (!test) throw new Invalid(message);
}
function secret(password: string, salt = randomBytes(16).toString("hex")) {
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
function fetchIconLater(id: number, href: string) {
  after(async () => {
    try {
      const icon = await favicon(new URL(href));
      if (!icon) return;
      // Skip if the bookmark was deleted or its URL changed while fetching.
      database()
        .prepare("UPDATE bookmarks SET icon=? WHERE id=? AND url=? AND icon IS NULL")
        .run(icon, id, href);
    } catch (error) {
      console.error("MarkDock icon fetch failed", error instanceof Error ? error.name : "unknown");
    }
  });
}
let failures = 0,
  reset = 0;
function verify(matches: () => boolean) {
  if (Date.now() >= reset) {
    failures = 0;
    reset = Date.now() + 60000;
  }
  check(failures < 10, "尝试次数过多，请稍后重试");
  if (!matches()) {
    failures++;
    throw new Invalid("密码错误");
  }
}

export async function POST(request: NextRequest) {
  const json = (data: unknown, status = 200) =>
    NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
  let savedBookmarkId: number | undefined;
  try {
    check(
      request.headers.get("x-navigation") === "1" &&
        [null, "same-origin"].includes(request.headers.get("sec-fetch-site")),
    );
    const token = request.cookies.get("nav_session")?.value;
    const db = database();
    const admin = authenticated(token);
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    if (multipart && !admin) return json({ error: "请先登录管理员账户" }, 401);
    if (multipart) check(request.headers.has("content-length"), "缺少上传大小");
    check(
      Number(request.headers.get("content-length")) <= (multipart ? maxLogoSize + 16384 : 16384),
      "请求过大",
    );
    const input = multipart
      ? await request
          .formData()
          .then((form) => ({ ...Object.fromEntries(form), action: "site" }))
          .catch(() => null)
      : await request.json().catch(() => null);
    check(input && typeof input === "object");
    const { action, id, category, symbol, order, password = "" } = input;
    const validId = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
    const text = (value: unknown, limit: number, required = true) => {
      check(typeof value === "string" && value.length <= limit && (!required || value.trim()));
      return value.trim();
    };
    check(typeof password === "string" && password.length <= 256);
    if (action === "login") {
      const key = process.env.ADMIN_PASSWORD;
      check(key && key.length >= 12, "请先在部署环境配置至少 12 位的 ADMIN_PASSWORD");
      verify(() => timingSafeEqual(digest(key), digest(password)));
      const session = randomBytes(32).toString("hex");
      const maxAge = 7 * 86400;
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      db.prepare("INSERT INTO sessions VALUES(?,?)").run(digest(session + key), Date.now() + maxAge * 1000);
      const response = json(board(true));
      response.cookies.set("nav_session", session, {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        maxAge,
        secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
      });
      return response;
    }
    if (action === "logout") {
      if (token)
        db.prepare("DELETE FROM sessions WHERE token=?").run(digest(token + process.env.ADMIN_PASSWORD));
      const response = json(board(false));
      response.cookies.delete("nav_session");
      return response;
    }
    if (action === "unlock") {
      check(validId(id));
      const item = db
        .prepare("SELECT url,description,secret FROM bookmarks WHERE id=? AND access='password'")
        .get(id);
      check(item && typeof item.secret === "string", "书签不存在");
      const saved = item.secret;
      verify(() => timingSafeEqual(Buffer.from(saved), Buffer.from(secret(password, saved.split(":")[0]))));
      return json({ url: item.url, description: item.description });
    }
    if (!admin) return json({ error: "请先登录管理员账户" }, 401);
    if (id !== undefined) check(validId(id));
    switch (action) {
      case "site": {
        const values = [
          text(input.name, 32),
          text(input.title, 80, false),
          text(input.description, 160, false),
        ];
        const reset = input.resetLogo === "1";
        const file = input.logo;
        // An unselected file input may be parsed as an empty string.
        check(file === undefined || file === "" || file instanceof File, "Logo 必须是图片文件");
        if (reset || file?.size) {
          const logo = reset ? null : await siteLogo(file);
          db.prepare("UPDATE site SET name=?,title=?,description=?,logo=?,logo_version=logo_version+1").run(
            ...values,
            logo,
          );
        } else {
          db.prepare("UPDATE site SET name=?,title=?,description=?").run(...values);
        }
        break;
      }
      case "category": {
        const name = text(input.name, 32);
        check(symbols.includes(symbol));
        check(
          !db.prepare("SELECT 1 FROM categories WHERE name=? AND id!=?").get(name, id ?? 0),
          "分类名称已存在",
        );
        if (id) db.prepare("UPDATE categories SET name=?,symbol=? WHERE id=?").run(name, symbol, id);
        else
          db.prepare(
            "INSERT INTO categories(name,symbol,position) SELECT ?,?,COALESCE(MAX(position),-1)+1 FROM categories",
          ).run(name, symbol);
        break;
      }
      case "bookmark": {
        const name = text(input.name, 64);
        const description = text(input.description, 256, false);
        const raw = text(input.url, 2048);
        check(URL.canParse(raw), "请输入完整网址");
        const url = new URL(raw);
        check(
          ["http:", "https:"].includes(url.protocol) && !url.username && !url.password,
          "仅支持不含登录凭据的 HTTP 或 HTTPS 网址",
        );
        check(validId(category) && Object.hasOwn(access, input.access));
        const old = id && db.prepare("SELECT url,icon,secret FROM bookmarks WHERE id=?").get(id);
        check(!id || old, "书签已删除");
        let hash = null;
        if (input.access === "password") {
          check(password.length >= 6 || (!password && old?.secret), "书签密码至少需要 6 位");
          hash = password ? secret(password) : old.secret;
        }
        const icon =
          old && new URL(old.url).origin === url.origin && old.icon ? old.icon : null;
        check(db.prepare("SELECT 1 FROM categories WHERE id=?").get(category), "请选择有效分类");
        const values = [name, url.href, description, category, input.access, hash, icon];
        let bookmarkId: number;
        if (id) {
          db.prepare(
            "UPDATE bookmarks SET name=?,url=?,description=?,category=?,access=?,secret=?,icon=? WHERE id=?",
          ).run(...values, id);
          bookmarkId = id;
        } else {
          const inserted = db
            .prepare(
              `INSERT INTO bookmarks(name,url,description,category,access,secret,icon,position)
          SELECT ?,?,?,?,?,?,?,COALESCE(MAX(position),-1)+1 FROM bookmarks`,
            )
            .run(...values);
          bookmarkId = Number(inserted.lastInsertRowid);
        }
        savedBookmarkId = bookmarkId;
        if (!icon) fetchIconLater(bookmarkId, url.href);
        break;
      }
      case "deleteCategory":
        check(validId(id));
        check(!db.prepare("SELECT 1 FROM bookmarks WHERE category=?").get(id), "请先移走或删除分类中的书签");
        db.prepare("DELETE FROM categories WHERE id=?").run(id);
        break;
      case "pin":
        check(validId(id));
        db.prepare(
          `UPDATE bookmarks SET pin=CASE WHEN pin IS NULL
          THEN (SELECT COALESCE(MIN(pin),1)-1 FROM bookmarks) END WHERE id=?`,
        ).run(id);
        break;
      case "deleteBookmark":
      case "star":
        check(validId(id));
        db.prepare(
          action === "star"
            ? "UPDATE bookmarks SET starred=1-starred WHERE id=?"
            : "DELETE FROM bookmarks WHERE id=?",
        ).run(id);
        break;
      case "sort": {
        // Category 0 represents the independent pinned section.
        check(category === undefined || category === 0 || validId(category));
        const current =
          category === 0
            ? db.prepare("SELECT id FROM bookmarks WHERE pin IS NOT NULL").all()
            : category
              ? db.prepare("SELECT id,pin FROM bookmarks WHERE category=? ORDER BY position,id").all(category)
              : db.prepare("SELECT id FROM categories").all();
        const sortable = category ? current.filter((row) => row.pin === null) : current;
        check(Array.isArray(order));
        const ids = new Set(order);
        check(
          order.length === sortable.length && sortable.every((row) => ids.has(row.id)),
          "列表已变化，请刷新页面",
        );
        const update = db.prepare(
          category === 0
            ? "UPDATE bookmarks SET pin=? WHERE id=?"
            : category
              ? "UPDATE bookmarks SET position=? WHERE id=?"
              : "UPDATE categories SET position=? WHERE id=?",
        );
        db.exec("BEGIN");
        try {
          // Keep pinned bookmarks' original slots available when they are unpinned.
          let next = 0;
          current.forEach((row, index) =>
            update.run(index, category && row.pin !== null ? row.id : order[next++]),
          );
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        break;
      }
      default:
        throw new Invalid("未知操作");
    }
    const data = board(true);
    return json(savedBookmarkId === undefined ? data : { ...data, savedBookmarkId });
  } catch (error) {
    if (error instanceof Invalid) return json({ error: error.message }, 400);
    console.error("MarkDock request failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "操作失败，请刷新后重试" }, 500);
  }
}
