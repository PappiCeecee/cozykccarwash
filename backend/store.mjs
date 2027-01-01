// SQLite storage (Node's built-in node:sqlite, no packages). Codes, sessions and device tokens are stored only as hashes.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path = ':memory:') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, email_key TEXT NOT NULL, code_hash TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS challenges_email ON challenges (email_key, created);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, email_key TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS devices (token_hash TEXT PRIMARY KEY, email_key TEXT NOT NULL, label TEXT, created INTEGER NOT NULL, last_used INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS hits (key TEXT NOT NULL, ts INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS hits_key ON hits (key, ts);`);
  return db;
}
