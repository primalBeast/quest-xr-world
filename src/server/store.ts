export interface WorldStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): unknown;
}

export interface WorldStore {
  prepare(sql: string): WorldStatement;
  transaction<T>(fn: () => T): () => T;
  close(): void;
}

type Row = Record<string, unknown>;

function norm(sql: string): string {
  return sql.replace(/\s+/g, " ").trim().toLowerCase();
}

export function createMemoryStore(): WorldStore {
  const tables = new Map<string, Row[]>();
  const seq = new Map<string, number>();

  const rows = (name: string): Row[] => {
    const existing = tables.get(name);
    if (existing) return existing;
    const created: Row[] = [];
    tables.set(name, created);
    return created;
  };

  const nextId = (name: string): number => {
    const value = (seq.get(name) ?? 0) + 1;
    seq.set(name, value);
    return value;
  };

  const upsert = (name: string, key: string, row: Row): void => {
    const list = rows(name);
    const index = list.findIndex((item) => item[key] === row[key]);
    if (index >= 0) list[index] = { ...list[index], ...row };
    else list.push(row);
  };

  const statement = (sql: string): WorldStatement => {
    const text = norm(sql);
    return {
      get(...params: unknown[]) {
        return runQuery(text, params, "get");
      },
      all(...params: unknown[]) {
        return runQuery(text, params, "all") as unknown[];
      },
      run(...params: unknown[]) {
        return runQuery(text, params, "run");
      },
    };
  };

  const runQuery = (text: string, params: unknown[], mode: "get" | "all" | "run"): unknown => {
    if (text === "select key, value from world_meta") return rows("world_meta").map((row) => ({ key: row.key, value: row.value }));
    if (text === "select payload from asset_templates") return rows("asset_templates").map((row) => ({ payload: row.payload }));
    if (text === "select payload from world_objects") return rows("world_objects").map((row) => ({ payload: row.payload }));
    if (text === "select payload from landmarks") return rows("landmarks").map((row) => ({ payload: row.payload }));
    if (text === "select payload from water_sources") return rows("water_sources").map((row) => ({ payload: row.payload }));
    if (text === "select payload from terrain_chunks") return rows("terrain_chunks").map((row) => ({ payload: row.payload }));
    if (text === "select payload from build_requests") return rows("build_requests").map((row) => ({ payload: row.payload }));
    if (text === "select user_key, payload from user_prefs") return rows("user_prefs").map((row) => ({ user_key: row.user_key, payload: row.payload }));
    if (text === "select value from world_meta where key = ?") {
      const row = rows("world_meta").find((item) => item.key === params[0]);
      return mode === "all" ? (row ? [row] : []) : row ? { value: row.value } : undefined;
    }
    if (text.startsWith("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value")) {
      upsert("world_meta", "key", { key: params[0], value: params[1] });
      return { changes: 1 };
    }
    if (text === "delete from world_meta where key = ?") {
      tables.set("world_meta", rows("world_meta").filter((row) => row.key !== params[0]));
      return { changes: 1 };
    }
    if (text === "delete from asset_templates") { tables.set("asset_templates", []); return { changes: 1 }; }
    if (text === "delete from world_objects") { tables.set("world_objects", []); return { changes: 1 }; }
    if (text === "delete from landmarks") { tables.set("landmarks", []); return { changes: 1 }; }
    if (text === "delete from water_sources") { tables.set("water_sources", []); return { changes: 1 }; }
    if (text === "delete from terrain_chunks") { tables.set("terrain_chunks", []); return { changes: 1 }; }
    if (text === "delete from build_requests") { tables.set("build_requests", []); return { changes: 1 }; }
    if (text === "delete from undo_log") { tables.set("undo_log", []); return { changes: 1 }; }
    if (text === "delete from redo_log") { tables.set("redo_log", []); return { changes: 1 }; }
    if (text === "delete from saved_worlds") { tables.set("saved_worlds", []); return { changes: 1 }; }
    if (text === "insert into asset_templates(id, payload, updated_at) values (?, ?, ?)") {
      rows("asset_templates").push({ id: params[0], payload: params[1], updated_at: params[2] });
      return { changes: 1 };
    }
    if (text.startsWith("insert into asset_templates(id, payload, updated_at) values(?, ?, ?) on conflict(id)")) {
      upsert("asset_templates", "id", { id: params[0], payload: params[1], updated_at: params[2] });
      return { changes: 1 };
    }
    if (text === "insert into world_objects(id, payload, updated_at) values (?, ?, ?)") {
      rows("world_objects").push({ id: params[0], payload: params[1], updated_at: params[2] });
      return { changes: 1 };
    }
    if (text === "insert into landmarks(id, payload) values (?, ?)") {
      rows("landmarks").push({ id: params[0], payload: params[1] });
      return { changes: 1 };
    }
    if (text === "insert into water_sources(id, payload) values (?, ?)") {
      rows("water_sources").push({ id: params[0], payload: params[1] });
      return { changes: 1 };
    }
    if (text === "insert into terrain_chunks(chunk_x, chunk_z, payload) values (?, ?, ?)") {
      rows("terrain_chunks").push({ chunk_x: params[0], chunk_z: params[1], payload: params[2] });
      return { changes: 1 };
    }
    if (text === "insert into build_requests(id, payload) values (?, ?)") {
      rows("build_requests").push({ id: params[0], payload: params[1] });
      return { changes: 1 };
    }
    if (text === "insert into undo_log(payload, created_at) values (?, ?)") {
      rows("undo_log").push({ id: nextId("undo_log"), payload: params[0], created_at: params[1] });
      return { changes: 1 };
    }
    if (text === "insert into redo_log(payload, created_at) values (?, ?)") {
      rows("redo_log").push({ id: nextId("redo_log"), payload: params[0], created_at: params[1] });
      return { changes: 1 };
    }
    if (text === "select count(*) as n from undo_log") return { n: rows("undo_log").length };
    if (text === "select count(*) as n from snapshots") return { n: rows("snapshots").length };
    if (text === "select count(*) as n from saved_worlds") return { n: rows("saved_worlds").length };
    if (text === "delete from undo_log where id in (select id from undo_log order by id asc limit ?)") {
      const limit = Number(params[0] ?? 0);
      const drop = new Set(rows("undo_log").slice().sort((a, b) => Number(a.id) - Number(b.id)).slice(0, limit).map((row) => row.id));
      tables.set("undo_log", rows("undo_log").filter((row) => !drop.has(row.id)));
      return { changes: drop.size };
    }
    if (text === "insert into snapshots(id, name, payload, created_at) values (?, ?, ?, ?)") {
      rows("snapshots").push({ id: params[0], name: params[1], payload: params[2], created_at: params[3] });
      return { changes: 1 };
    }
    if (text === "select id, name, created_at as createdat from snapshots order by created_at desc") {
      return rows("snapshots")
        .slice()
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((row) => ({ id: row.id, name: row.name, createdAt: row.created_at }));
    }
    if (text === "select payload from snapshots where id = ?") {
      const row = rows("snapshots").find((item) => item.id === params[0]);
      return row ? { payload: row.payload } : undefined;
    }
    if (text === "select id, payload from undo_log order by id desc limit 1") {
      const row = rows("undo_log").slice().sort((a, b) => Number(b.id) - Number(a.id))[0];
      return row ? { id: row.id, payload: row.payload } : undefined;
    }
    if (text === "select id, payload from redo_log order by id desc limit 1") {
      const row = rows("redo_log").slice().sort((a, b) => Number(b.id) - Number(a.id))[0];
      return row ? { id: row.id, payload: row.payload } : undefined;
    }
    if (text === "delete from undo_log where id = ?") {
      tables.set("undo_log", rows("undo_log").filter((row) => row.id !== params[0]));
      return { changes: 1 };
    }
    if (text === "delete from redo_log where id = ?") {
      tables.set("redo_log", rows("redo_log").filter((row) => row.id !== params[0]));
      return { changes: 1 };
    }
    if (text.startsWith("insert into user_prefs(user_key, payload) values (?, ?) on conflict(user_key)")) {
      upsert("user_prefs", "user_key", { user_key: params[0], payload: params[1] });
      return { changes: 1 };
    }
    if (text === "select id from saved_worlds order by updated_at asc limit 1") {
      const row = rows("saved_worlds").slice().sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)))[0];
      return row ? { id: row.id } : undefined;
    }
    if (text === "select id, name, preset, updated_at, thumbnail, payload from saved_worlds order by updated_at desc") {
      return rows("saved_worlds").slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    }
    if (text === "select id, name, preset, updated_at, thumbnail, payload from saved_worlds") {
      return rows("saved_worlds").slice();
    }
    if (text === "select id, name, preset, updated_at, thumbnail, payload from saved_worlds where id = ?") {
      return rows("saved_worlds").find((row) => row.id === params[0]);
    }
    if (text.startsWith("insert into saved_worlds(id, name, preset, updated_at, thumbnail, payload) values (?, ?, ?, ?, ?, ?)")) {
      upsert("saved_worlds", "id", {
        id: params[0],
        name: params[1],
        preset: params[2],
        updated_at: params[3],
        thumbnail: params[4],
        payload: params[5],
      });
      return { changes: 1 };
    }
    if (text === "update saved_worlds set name = ?, updated_at = ? where id = ?") {
      const row = rows("saved_worlds").find((item) => item.id === params[2]);
      if (row) {
        row.name = params[0];
        row.updated_at = params[1];
      }
      return { changes: row ? 1 : 0 };
    }
    if (text === "delete from saved_worlds where id = ?") {
      tables.set("saved_worlds", rows("saved_worlds").filter((row) => row.id !== params[0]));
      return { changes: 1 };
    }
    throw new Error(`Unsupported memory query: ${text}`);
  };

  return {
    prepare: statement,
    transaction<T>(fn: () => T) {
      return () => fn();
    },
    close() {},
  };
}
