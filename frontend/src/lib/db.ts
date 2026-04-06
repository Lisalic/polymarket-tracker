import fs from "fs";
import path from "path";
import Database from "better-sqlite3";

function resolveDbPath(): string {
  const raw = process.env.DATABASE_PATH;
  if (!raw?.trim()) {
    throw new Error(
      "DATABASE_PATH is not set. Point it at the shared SQLite file (same as the Python backend).",
    );
  }
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

export function openReadonlyDb(): Database.Database {
  const dbPath = resolveDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(
      `Database file not found: ${dbPath}. Run the Python daemon once to create it.`,
    );
  }
  return new Database(dbPath, { readonly: true, fileMustExist: true });
}
