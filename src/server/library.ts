import { seedMiddleEarth } from "../shared/middleEarthSeed.ts";
import { island } from "../shared/heightmap.ts";
import { repairChristmas } from "../shared/islandRepair.ts";
import { destinations, portalTarget, type Destination, type PortalGrip } from "../shared/portal.ts";
import { createId, nowIso } from "../shared/ids.ts";
import type { WorldPresetId, WorldState } from "../shared/schema.ts";
import { createMemoryStore, type WorldStore } from "./store.ts";
import { WorldEngine } from "./world.ts";

export interface WorldCard {
  id: string;
  name: string;
  preset: WorldPresetId;
  updatedAt: string;
  thumbnail: string | null;
  objectCount: number;
}

const PRESETS: WorldPresetId[] = ["starter-island", "archipelago", "alpine-valley", "calm-ocean", "object-mall", "middle-earth"];
const MAX_WORLDS = 24;
export const STARTER_WORLD_ID = "starter-island";
export const MIDDLE_EARTH_WORLD_ID = "middle-earth";

export class WorldLibrary {
  activeId = "";

  constructor(private db: WorldStore, private world: WorldEngine) {}

  private syncDesigns() {
    const states = this.exportCatalog().worlds.filter(w=>w.id!==this.activeId)
      .map(w=>JSON.parse(w.payload) as WorldState);
    this.world.shareDesigns(states);
  }

  private load(row: NonNullable<ReturnType<WorldLibrary["row"]>>) {
    const state = JSON.parse(row.payload) as WorldState;
    // Persist migration markers in the saved slot as well as the active tables.
    if(seedMiddleEarth(state))this.writeRecord(row.id,row.name,"middle-earth",state,row.thumbnail);
    const revision=this.world.revision;
    this.world.restoreFromState({...state, worldId: row.id, worldName: row.name});
    this.world.revision=Math.max(revision,this.world.revision);
    this.syncDesigns();
  }

  private upgradeIsland() {
    const row=this.row(STARTER_WORLD_ID);
    if (!row || row.preset!=="starter-island") return false;
    const state=JSON.parse(row.payload) as WorldState;
    if (!repairChristmas(state)) return false;
    this.writeRecord(row.id,row.name,"starter-island",state,row.thumbnail);
    return true;
  }

  private clearHistory() {
    this.db.prepare("delete from undo_log").run();
    this.db.prepare("delete from redo_log").run();
  }

  migrate(): void {
    const count = (this.db.prepare("select count(*) as n from saved_worlds").get() as { n: number }).n;
    if (count === 0) {
      this.world.repairStarterIsland();
      this.world.shareDesigns([]);
      const id = STARTER_WORLD_ID;
      const state = this.world.getState();
      state.worldId = id;
      if (repairChristmas(state)) this.world.restoreFromState(state);
      this.writeRecord(id, "Starter Island", (this.world.biomeRules.preset ?? "starter-island") as WorldPresetId, state, null);
      this.activeId = id;
      this.setMeta("activeWorldId", id);
      this.world.worldId = id;
      this.openDefaultWorld();
      return;
    }
    this.upgradeIsland();
    this.activeId = this.meta("activeWorldId") || (this.db.prepare("select id from saved_worlds order by updated_at asc limit 1").get() as { id: string }).id;
    const row = this.row(this.activeId);
    if (row) this.load(row);
    this.world.repairStarterIsland();
    this.openDefaultWorld();
  }

  private ensureMiddleEarth(): string | null {
    if (!island) return null;
    const existing = this.row(MIDDLE_EARTH_WORLD_ID) ?? this.list().find((world) => world.preset === "middle-earth");
    if (existing) return existing.id;
    if (this.activeId && this.row(this.activeId)) this.saveActive();
    this.world.resetToPreset("middle-earth");
    this.world.worldId = MIDDLE_EARTH_WORLD_ID;
    this.world.worldName = "Middle-earth";
    const state = this.world.getState();
    state.worldId = MIDDLE_EARTH_WORLD_ID;
    state.worldName = "Middle-earth";
    state.startPreset = "middle-earth";
    this.writeRecord(MIDDLE_EARTH_WORLD_ID, "Middle-earth", "middle-earth", state, null);
    return MIDDLE_EARTH_WORLD_ID;
  }

  openDefaultWorld(): boolean {
    if (!island) return false;
    const startup=island.grid.shire?"shire-0.6.7":"middle-earth-0.6.5";
    if(this.meta("defaultStartup")===startup)return false;
    if (this.activeId && this.row(this.activeId)) this.saveActive();
    const id = this.ensureMiddleEarth();
    if (!id) return false;
    this.activeId = id;
    this.load(this.row(id)!);
    this.saveActive();
    this.setMeta("defaultStartup", startup);
    this.setMeta("activeWorldId", id);
    this.world.announce();
    return true;
  }

  list(): WorldCard[] {
    const rows = this.db.prepare("select id, name, preset, updated_at, thumbnail, payload from saved_worlds order by updated_at desc").all() as Array<{
      id: string;
      name: string;
      preset: WorldPresetId;
      updated_at: string;
      thumbnail: string | null;
      payload: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      preset: row.preset,
      updatedAt: row.updated_at,
      thumbnail: row.thumbnail,
      objectCount: (JSON.parse(row.payload) as WorldState).objects?.length ?? 0,
    }));
  }

  preview(id: string): WorldState {
    const row = this.row(id);
    if (!row) throw new Error("World not found");
    return JSON.parse(row.payload) as WorldState;
  }

  saveActive(thumbnail?: string | null): WorldCard {
    if (!this.activeId) this.migrate();
    const current = this.row(this.activeId);
    const state = this.world.getState();
    state.worldId = this.activeId;
    state.worldName = current?.name ?? "Starter Island";
    state.startPreset = (current?.preset ?? "starter-island") as WorldPresetId;
    state.updatedAt = nowIso();
    if (thumbnail && /^data:image\/(jpeg|png|webp);base64,/.test(thumbnail)) state.thumbnail = thumbnail.slice(0, 180_000);
    else if (current?.thumbnail) state.thumbnail = current.thumbnail;
    this.writeRecord(this.activeId, state.worldName, state.startPreset, state, state.thumbnail ?? null);
    return this.list().find((item) => item.id === this.activeId)!;
  }

  create(name: string, preset: string): WorldCard {
    if (this.list().length >= MAX_WORLDS) throw new Error("World limit reached");
    if(preset==="middle-earth" && !island)throw Error("Middle-earth assets unavailable");
    const start = PRESETS.includes(preset as WorldPresetId) ? (preset as WorldPresetId) : "starter-island";
    this.saveActive();
    this.clearHistory();
    const id = createId("world");
    const clean = name.trim().slice(0, 60) || "New World";
    this.activeId = id;
    this.world.worldId = id;
    this.world.worldName = clean;
    this.world.thumbnail = "";
    this.world.resetToPreset(start);
    this.syncDesigns();
    this.writeRecord(id, clean, start, this.world.getState(), null);
    this.setMeta("activeWorldId", id);
    this.world.announce();
    return this.list().find((item) => item.id === id)!;
  }

  destinationCard(destination:Destination) {
    const matches=this.list().filter(w=>w.preset===destination).sort((a,b)=>a.id.localeCompare(b.id));
    return matches.find(w=>w.id===STARTER_WORLD_ID) ?? matches[0];
  }

  travel(destination:Destination,from:string,carry:PortalGrip[]=[]):WorldState {
    if (this.activeId!==from) throw new Error("World changed. Choose your destination again.");
    if (destination!=="starter-island" && destination!=="object-mall" && destination!=="middle-earth") throw new Error("Unknown destination");
    const target=this.destinationCard(destination);
    if (!Array.isArray(carry) || carry.length>2) throw new Error("Invalid portal grips");
    if (carry.length) {
      if (portalTarget(this.world.biomeRules.preset)!==destination || target?.id===from) throw new Error("Invalid portal destination");
      return this.transfer(destination,target,carry);
    }
    if (target) return this.open(target.id);
    this.create(destinations[destination],destination);
    return this.world.getState();
  }

  private transfer(destination:Destination,target:WorldCard|undefined,carry:PortalGrip[]) {
    if (!target && this.list().length>=MAX_WORLDS) throw new Error("World limit reached");
    const current=this.row(this.activeId)!;
    const source=this.world.getState();
    const id=target?.id ?? createId("world");
    const staged=new WorldEngine(createMemoryStore());
    if (target) staged.restoreFromState(this.preview(id));
    else staged.resetToPreset(destination);
    staged.worldId=id;
    staged.worldName=target?.name ?? destinations[destination];
    staged.shareDesigns([source,...this.exportCatalog().worlds
      .filter(w=>w.id!==id && w.id!==current.id).map(w=>JSON.parse(w.payload) as WorldState)]);
    // Validate both hands first, including unavailable objects, duplicate IDs and capacity.
    for (const grip of carry) staged.receiveGrip(this.world,grip);
    const outgoing=new Set(carry.map(g=>g.id));
    source.objects=source.objects.filter(o=>!outgoing.has(o.id));
    source.portalAway=[...new Set([...(source.portalAway??[]),...outgoing])];
    staged.revision=Math.max(staged.revision,source.revision);
    const next=staged.getState();
    this.db.transaction(()=>{
      this.writeRecord(current.id,current.name,current.preset as WorldPresetId,source,current.thumbnail);
      this.writeRecord(id,staged.worldName,destination,next,target?.thumbnail??null);
      this.clearHistory();
      this.world.restoreFromState(next);
      this.setMeta("activeWorldId",id);
    })();
    this.activeId=id;
    this.world.announce();
    return this.world.getState();
  }

  open(id: string): WorldState {
    const row = this.row(id);
    if (!row) throw new Error("World not found");
    if(row.preset==="middle-earth" && !island)throw Error("Middle-earth assets unavailable");
    if (this.activeId === id) return this.world.getState();
    if (this.activeId && this.row(this.activeId)) this.saveActive();
    this.clearHistory();
    this.activeId = id;
    this.load(row);
    this.setMeta("activeWorldId", id);
    this.world.announce();
    return this.world.getState();
  }

  restoreSnapshot(id:string,canTravel=true):WorldState {
    const row=this.db.prepare("select payload from snapshots where id = ?").get(id) as {payload:string}|undefined;
    if(!row)throw Error("Snapshot not found");
    const saved=JSON.parse(row.payload) as WorldState;
    if(saved.worldId!==this.activeId && (saved.biomeRules?.preset==="middle-earth" || this.world.biomeRules.preset==="middle-earth")){
      if(!saved.worldId || !canTravel)throw Error("Open the saved world before restoring this snapshot");
      this.open(saved.worldId);
    }
    return this.world.restoreSnapshot(id);
  }

  close(thumbnail?: string | null): { closed: true; worlds: WorldCard[] } {
    this.saveActive(thumbnail);
    return { closed: true, worlds: this.list() };
  }

  rename(id: string, name: string): WorldCard {
    const row = this.row(id);
    if (!row) throw new Error("World not found");
    const clean = name.trim().slice(0, 60);
    if (!clean) throw new Error("World name required");
    this.db.prepare("update saved_worlds set name = ?, updated_at = ? where id = ?").run(clean, nowIso(), id);
    if (this.activeId === id) this.world.worldName = clean;
    return this.list().find((item) => item.id === id)!;
  }

  duplicate(id: string): WorldCard {
    const row = this.row(id);
    if (!row) throw new Error("World not found");
    if (this.list().length >= MAX_WORLDS) throw new Error("World limit reached");
    const copyId = createId("world");
    this.writeRecord(copyId, `${row.name} copy`, row.preset as WorldPresetId, JSON.parse(row.payload) as WorldState, row.thumbnail);
    return this.list().find((item) => item.id === copyId)!;
  }

  delete(id: string): { deleted: string; worlds: WorldCard[] } {
    if (this.list().length <= 1) throw new Error("Cannot delete the last world");
    this.db.prepare("delete from saved_worlds where id = ?").run(id);
    if (this.activeId === id) {
      const next = this.list()[0];
      this.open(next.id);
    }
    return { deleted: id, worlds: this.list() };
  }

  exportCatalog(): { defaultStartup:string; activeId: string; worlds: Array<WorldCard & { payload: string }> } {
    const rows = this.db.prepare("select id, name, preset, updated_at, thumbnail, payload from saved_worlds").all() as Array<{
      id: string;
      name: string;
      preset: WorldPresetId;
      updated_at: string;
      thumbnail: string | null;
      payload: string;
    }>;
    return {
      defaultStartup:this.meta("defaultStartup"),
      activeId: this.activeId,
      worlds: rows.map((row) => ({
        id: row.id,
        name: row.name,
        preset: row.preset,
        updatedAt: row.updated_at,
        thumbnail: row.thumbnail,
        objectCount: 0,
        payload: row.payload,
      })),
    };
  }

  importCatalog(catalog: { defaultStartup?:string; activeId?: string; worlds?: Array<{ id?: string; name?: string; preset?: WorldPresetId; updatedAt?: string; thumbnail?: string | null; payload?: unknown }> }): boolean {
    const worlds = Array.isArray(catalog.worlds) ? catalog.worlds : [];
    if (!worlds.length) throw new Error("catalog has no worlds");
    this.db.prepare("delete from saved_worlds").run();
    let imported = 0;
    for (const world of worlds) {
      if (!world?.id) continue;
      const payload = typeof world.payload === "string" ? world.payload : JSON.stringify(world.payload ?? {});
      try {
        JSON.parse(payload);
      } catch (error) {
        console.error("[hydrate] skipped catalog world with invalid payload", world.id, error);
        continue;
      }
      this.db.prepare("insert into saved_worlds(id, name, preset, updated_at, thumbnail, payload) values (?, ?, ?, ?, ?, ?)").run(
        world.id,
        world.name || "Starter Island",
        world.preset || "starter-island",
        world.updatedAt || nowIso(),
        world.thumbnail ?? null,
        payload,
      );
      imported += 1;
    }
    if (!imported) throw new Error("catalog worlds could not be imported");
    this.setMeta("defaultStartup",catalog.defaultStartup??"");
    const upgraded = this.upgradeIsland();
    const activeId = catalog.activeId && this.row(catalog.activeId) ? catalog.activeId : (this.db.prepare("select id from saved_worlds order by updated_at asc limit 1").get() as { id: string }).id;
    this.activeId = activeId;
    this.setMeta("activeWorldId", activeId);
    const row = this.row(activeId);
    if (row) this.load(row);
    this.world.repairStarterIsland();
    return upgraded;
  }

  private row(id: string) {
    return this.db.prepare("select id, name, preset, updated_at, thumbnail, payload from saved_worlds where id = ?").get(id) as
      | { id: string; name: string; preset: string; updated_at: string; thumbnail: string | null; payload: string }
      | undefined;
  }

  private writeRecord(id: string, name: string, preset: WorldPresetId, state: WorldState, thumbnail: string | null): void {
    state.worldId = id;
    state.worldName = name;
    state.startPreset = preset;
    if (id===STARTER_WORLD_ID) state.christmasRepair50=true;
    this.db.prepare(
      "insert into saved_worlds(id, name, preset, updated_at, thumbnail, payload) values (?, ?, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, preset = excluded.preset, updated_at = excluded.updated_at, thumbnail = excluded.thumbnail, payload = excluded.payload",
    ).run(id, name, preset, nowIso(), thumbnail, JSON.stringify(state));
  }

  private meta(key: string): string {
    return (this.db.prepare("select value from world_meta where key = ?").get(key) as { value: string } | undefined)?.value ?? "";
  }

  private setMeta(key: string, value: string): void {
    this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(key, value);
  }
}
