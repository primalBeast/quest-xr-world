import type { SaveMeta } from "./saves.ts";
import type { WorldState } from "../shared/schema.ts";

export interface LocalSave extends SaveMeta {
  world: WorldState;
}

const DB_NAME = "quest-xr-local-saves";
const STORE = "saves";
const memory = new Map<string, LocalSave>();

function cloneSave(save: LocalSave): LocalSave {
  return {
    id: save.id,
    name: save.name,
    createdAt: save.createdAt,
    world: structuredClone(save.world),
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function readAll(): Promise<LocalSave[]> {
  const db = await openDb();
  if (!db) return [...memory.values()].map(cloneSave);
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result as LocalSave[]).map(cloneSave));
    request.onerror = () => resolve([...memory.values()].map(cloneSave));
  });
}

async function writeAll(saves: LocalSave[]): Promise<void> {
  memory.clear();
  for (const save of saves) memory.set(save.id, cloneSave(save));
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    store.clear();
    for (const save of saves) store.put(cloneSave(save));
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function listLocalSaves(): Promise<SaveMeta[]> {
  const saves = await readAll();
  return saves
    .map(({ id, name, createdAt }) => ({ id, name, createdAt }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function writeLocalSave(name: string, world: WorldState, replace = false): Promise<SaveMeta> {
  const saves = await readAll();
  const kept = replace ? saves.filter((save) => save.name !== name) : saves;
  if (kept.length >= 30) throw new Error("Snapshot limit reached");
  const meta = { id: `local-snap-${Math.random().toString(36).slice(2, 10)}`, name, createdAt: new Date().toISOString() };
  kept.push({ ...meta, world: structuredClone(world) });
  await writeAll(kept);
  return meta;
}

export async function readLocalSave(id: string): Promise<WorldState> {
  const save = (await readAll()).find((item) => item.id === id);
  if (!save) throw new Error(`Snapshot ${id} not found`);
  return structuredClone(save.world);
}

export function resetLocalSavesForTests() {
  memory.clear();
}
