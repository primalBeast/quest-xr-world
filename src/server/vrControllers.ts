import {
  bindVrControllerInput,
  defaultVrControllerConfig,
  normalizeVrControllerConfig,
  updateVrControllerConfig,
  type VrControllerConfig,
} from "../shared/vrControllerConfig.ts";
import { sql, usingPostgres } from "./pg.ts";
import type { WorldStore } from "./store.ts";

const META_KEY = "vrControllerConfig";
const BLOB_ID = "vr-controllers";

let current = defaultVrControllerConfig();
let loaded = false;

export function getVrControllerConfig(): VrControllerConfig {
  return current;
}

function parseConfig(payload: string | undefined): VrControllerConfig {
  if (!payload) return defaultVrControllerConfig();
  try {
    return normalizeVrControllerConfig(JSON.parse(payload));
  } catch {
    return defaultVrControllerConfig();
  }
}

export async function loadVrControllerConfig(worldDb: WorldStore | null): Promise<VrControllerConfig> {
  if (usingPostgres()) {
    await sql(`create table if not exists world_blob (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    const rows = await sql<{ payload: string }>("select payload from world_blob where id = $1", [BLOB_ID]);
    current = parseConfig(rows[0]?.payload);
    loaded = true;
    return current;
  }
  const row = worldDb?.prepare("select value from world_meta where key = ?").get(META_KEY) as { value?: string } | undefined;
  current = parseConfig(row?.value);
  loaded = true;
  return current;
}

export async function ensureVrControllerConfig(worldDb: WorldStore | null): Promise<VrControllerConfig> {
  if (!loaded) await loadVrControllerConfig(worldDb);
  return current;
}

async function persist(worldDb: WorldStore | null): Promise<void> {
  const payload = JSON.stringify(current);
  if (usingPostgres()) {
    await sql(`create table if not exists world_blob (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    await sql(
      "insert into world_blob(id, payload, updated_at) values ($1, $2, now()) on conflict (id) do update set payload = excluded.payload, updated_at = now()",
      [BLOB_ID, payload],
    );
    return;
  }
  worldDb?.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(META_KEY, payload);
}

export async function saveVrControllerConfig(next: VrControllerConfig, worldDb: WorldStore | null): Promise<VrControllerConfig> {
  current = normalizeVrControllerConfig(next, Date.now());
  current.updatedAt = Date.now();
  loaded = true;
  await persist(worldDb);
  return current;
}

export async function setVrControllerBinding(
  hand: unknown,
  input: unknown,
  action: unknown,
  worldDb: WorldStore | null,
): Promise<VrControllerConfig> {
  await ensureVrControllerConfig(worldDb);
  return saveVrControllerConfig(bindVrControllerInput(current, hand, input, action), worldDb);
}

export async function patchVrControllerConfig(
  patch: Record<string, unknown>,
  worldDb: WorldStore | null,
): Promise<VrControllerConfig> {
  await ensureVrControllerConfig(worldDb);
  return saveVrControllerConfig(updateVrControllerConfig(current, patch), worldDb);
}

export async function resetVrControllerConfig(worldDb: WorldStore | null): Promise<VrControllerConfig> {
  return saveVrControllerConfig(defaultVrControllerConfig(Date.now()), worldDb);
}
