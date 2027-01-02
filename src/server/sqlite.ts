import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { WorldStore } from "./store.ts";

export type SqliteDb = Database.Database;

const SCHEMA = `
create table if not exists world_meta (
  key text primary key,
  value text not null
);
create table if not exists asset_templates (
  id text primary key,
  payload text not null,
  updated_at text not null
);
create table if not exists world_objects (
  id text primary key,
  payload text not null,
  updated_at text not null
);
create table if not exists landmarks (
  id text primary key,
  payload text not null
);
create table if not exists water_sources (
  id text primary key,
  payload text not null
);
create table if not exists terrain_chunks (
  chunk_x integer not null,
  chunk_z integer not null,
  payload text not null,
  primary key (chunk_x, chunk_z)
);
create table if not exists snapshots (
  id text primary key,
  name text not null,
  payload text not null,
  created_at text not null
);
create table if not exists undo_log (
  id integer primary key autoincrement,
  payload text not null,
  created_at text not null
);
create table if not exists redo_log (
  id integer primary key autoincrement,
  payload text not null,
  created_at text not null
);
create table if not exists build_requests (
  id text primary key,
  payload text not null
);
create table if not exists user_prefs (
  user_key text primary key,
  payload text not null
);
create table if not exists bug_reports (
  id text primary key,
  payload text not null,
  created_at text not null
);
create table if not exists saved_worlds (
  id text primary key,
  name text not null,
  preset text not null,
  updated_at text not null,
  thumbnail text,
  payload text not null
);
`;

export function openSqlite(path: string): WorldStore {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  return db;
}
