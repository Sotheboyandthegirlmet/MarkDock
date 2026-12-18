import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { Board } from "./model";
import { examples } from "./seed";

let connection: DatabaseSync;
export function database() {
  if (connection) return connection;
  const directory = process.env.DATA_DIR || "./data";
  mkdirSync(directory, { recursive: true });
  const current = join(directory, "markdock.db");
  const legacy = join(directory, "navigation.db");
  const db = new DatabaseSync(!existsSync(current) && existsSync(legacy) ? legacy : current, {
    timeout: 5000,
  });
  db.exec("BEGIN IMMEDIATE");
  try {
    if (db.prepare("PRAGMA user_version").get()?.user_version === 0) {
      db.exec(`
        CREATE TABLE categories (
          id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,
          symbol TEXT NOT NULL, position INTEGER NOT NULL
        );
        CREATE TABLE bookmarks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
          name TEXT NOT NULL, url TEXT NOT NULL, description TEXT NOT NULL, icon TEXT,
          position INTEGER NOT NULL, starred INTEGER NOT NULL DEFAULT 0,
          access TEXT NOT NULL CHECK(access IN ('public','private','password')), secret TEXT
        );
        CREATE TABLE sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
        PRAGMA user_version = 1;
      `);
      if (process.env.SEED_DEMO !== "false") {
        examples.forEach(([title, symbol, items], index) => {
          const { lastInsertRowid } = db
            .prepare("INSERT INTO categories(name,symbol,position) VALUES(?,?,?)")
            .run(title, symbol, index);
          items.forEach(([name, host, description, icon], i) => {
            db.prepare(
              `INSERT INTO bookmarks(category,name,url,description,icon,position,starred,access)
              VALUES(?,?,?,?,?,?,?,'public')`,
            ).run(
              lastInsertRowid,
              name,
              "https://" + host + "/",
              description,
              "/logos/" + icon + ".svg",
              i,
              Number(["GitHub", "Notion", "ChatGPT", "Figma"].includes(name)),
            );
          });
        });
      }
    }
    if (db.prepare("PRAGMA user_version").get()?.user_version === 1) {
      db.exec("ALTER TABLE bookmarks ADD COLUMN pin INTEGER; PRAGMA user_version = 2");
    }
    if (db.prepare("PRAGMA user_version").get()?.user_version === 2) {
      db.exec(`
        CREATE TABLE site (
          id INTEGER PRIMARY KEY CHECK (id=1), name TEXT NOT NULL,
          title TEXT NOT NULL, description TEXT NOT NULL,
          logo BLOB, logo_version INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO site(id,name,title,description) VALUES(1,'MarkDock','','私人书签导航');
        PRAGMA user_version = 3;
      `);
    }
    if (db.prepare("PRAGMA user_version").get()?.user_version === 3) {
      db.exec(`
        CREATE TABLE themes (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL,
          created INTEGER NOT NULL, package BLOB NOT NULL
        );
        PRAGMA user_version = 4;
      `);
    }
    db.exec("COMMIT");
    connection = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function authenticated(token?: string) {
  return (
    !!token &&
    !!process.env.ADMIN_PASSWORD &&
    !!database()
      .prepare("SELECT 1 FROM sessions WHERE token=? AND expires>?")
      .get(digest(token + process.env.ADMIN_PASSWORD), Date.now())
  );
}

export function board(admin: boolean): Board {
  const db = database();
  const site = db
    .prepare(
      `SELECT name,title,description,
    CASE WHEN logo IS NULL THEN '/icon.svg' ELSE '/api/logo?v=' || logo_version END AS logo FROM site`,
    )
    .get();
  const categories = db.prepare("SELECT id,name,symbol FROM categories ORDER BY position,id").all();
  const bookmarks = db
    .prepare(
      `
    SELECT id,category,name,starred,pin,access,
      CASE WHEN access!='password' THEN description ELSE '' END AS description,
      CASE WHEN access!='password' THEN icon END AS icon,
      CASE WHEN access!='password' THEN url END AS url
    FROM bookmarks WHERE ? OR access!='private' ORDER BY pin IS NULL,pin,position,id
  `,
    )
    .all(Number(admin));
  return {
    admin,
    site,
    categories: admin ? categories : categories.filter((c) => bookmarks.some((b) => b.category === c.id)),
    bookmarks,
  } as Board;
}
