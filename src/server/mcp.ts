import { APP_NAME, APP_VERSION } from "../shared/version.ts";
import type { AssetTemplate, PaintKind, Vec3, WorldObject } from "../shared/schema.ts";
import type { WorldEngine } from "./world.ts";
import type { WorldLibrary } from "./library.ts";
import type { ForceKind as ForceInputKind } from "../shared/physics.ts";
import { atmosphereSnapshot, normalizeWeather, sunElevation } from "../shared/atmosphere.ts";
import type { Weather } from "../shared/schema.ts";
import { resolveTeleport, teleportDestinations, teleportPoseFor, worldTeleportInput } from "../shared/teleport.ts";
import { publicBugReport, type StoredBugReport } from "../shared/bugReport.ts";

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const vec3 = {
  type: "object",
  properties: { x: { type: "number" }, y: { type: "number" }, z: { type: "number" } },
  required: ["x", "y", "z"],
};

export const MCP_TOOLS: McpTool[] = [
  { name: "get_version", description: "Return app version, schema version, and world revision.", inputSchema: { type: "object", properties: {} } },
  { name: "list_worlds", description: "List saved worlds.", inputSchema: { type: "object", properties: {} } },
  { name: "create_world", description: "Create and open a named world from a preset.", inputSchema: { type: "object", properties: { name: { type: "string" }, preset: { type: "string" } }, required: ["name"] } },
  { name: "open_world", description: "Open a saved world by id.", inputSchema: { type: "object", properties: { worldId: { type: "string" } }, required: ["worldId"] } },
  { name: "close_world", description: "Save and close the active world.", inputSchema: { type: "object", properties: {} } },
  { name: "delete_world", description: "Delete a saved world.", inputSchema: { type: "object", properties: { worldId: { type: "string" } }, required: ["worldId"] } },
  { name: "get_player_pose", description: "Return the live player pose for the active world.", inputSchema: { type: "object", properties: {} } },
  { name: "spawn_in_front_of_player", description: "Spawn an object a few meters in front of the live player.", inputSchema: { type: "object", properties: { name: { type: "string" }, distance: { type: "number" }, facePlayer: { type: "boolean" }, yOffset: { type: "number" }, scale: { type: "number" }, type: { type: "string" }, parts: { type: "array" } } } },
  { name: "spawn_composite_object", description: "Spawn a custom composite object at x,z.", inputSchema: { type: "object", properties: { name: { type: "string" }, x: { type: "number" }, z: { type: "number" }, y: { type: "number" }, parts: { type: "array" }, scale: { type: "number" } }, required: ["x", "z", "parts"] } },
  { name: "list_world_objects", description: "List spawned world objects.", inputSchema: { type: "object", properties: {} } },
  { name: "update_world_object", description: "Move or update a spawned object.", inputSchema: { type: "object", properties: { id: { type: "string" }, patch: { type: "object" } }, required: ["id"] } },
  { name: "remove_world_object", description: "Remove a spawned object.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "get_world_state", description: "Return the full versioned world state.", inputSchema: { type: "object", properties: {} } },
  { name: "list_objects", description: "List placed world objects, optionally filtered by template.", inputSchema: { type: "object", properties: { templateId: { type: "string" } } } },
  {
    name: "add_object",
    description: "Place an object at exact world coordinates. Coordinates persist across restarts.",
    inputSchema: {
      type: "object",
      properties: {
        templateId: { type: "string" },
        name: { type: "string" },
        position: vec3,
        rotation: { type: "object" },
        scale: vec3,
        props: { type: "object" },
        anchor: { type: "object" },
      },
      required: ["templateId", "position"],
    },
  },
  {
    name: "update_object",
    description: "Update an object's properties without changing its identity.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, patch: { type: "object" } }, required: ["id", "patch"] },
  },
  {
    name: "move_object",
    description: "Move an object to exact world coordinates.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, position: vec3, rotation: { type: "object" } }, required: ["id", "position"] },
  },
  { name: "delete_object", description: "Delete a placed object.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "list_asset_templates", description: "List reusable asset templates and LOD tiers.", inputSchema: { type: "object", properties: {} } },
  {
    name: "register_or_upgrade_template",
    description: "Create or upgrade a reusable asset template. Every instance updates in place and keeps its coordinates.",
    inputSchema: { type: "object", properties: { template: { type: "object" } }, required: ["template"] },
  },
  { name: "get_atmosphere", description: "Return the current time of day, weather, sun, moon, and star visibility.", inputSchema: { type: "object", properties: {} } },
  {
    name: "set_atmosphere",
    description: "Set the time of day from 0 to 24 and/or the weather state.",
    inputSchema: {
      type: "object",
      properties: {
        timeOfDay: { type: "number" },
        weather: { type: "string", enum: ["clear", "partly_cloudy", "overcast", "misty_fog", "light_rain", "rainstorm", "snow_flurry", "fog", "rain", "snow"] },
      },
    },
  },
  {
    name: "set_environment",
    description: "Set time of day, sun elevation, weather, and sky preset.",
    inputSchema: {
      type: "object",
      properties: {
        timeOfDay: { type: "number" },
        sunElevation: { type: "number" },
        weather: { type: "string", enum: ["clear", "fog", "rain", "snow", "partly_cloudy", "overcast", "misty_fog", "light_rain", "rainstorm", "snow_flurry"] },
        skyPreset: { type: "string" },
      },
    },
  },
  {
    name: "sculpt_terrain",
    description: "Raise, lower, or smooth terrain around a world coordinate.",
    inputSchema: {
      type: "object",
      properties: {
        x: { type: "number" },
        z: { type: "number" },
        radius: { type: "number" },
        amount: { type: "number" },
        mode: { type: "string", enum: ["raise", "lower", "smooth"] },
      },
      required: ["x", "z", "mode"],
    },
  },
  {
    name: "paint_terrain",
    description: "Paint grass, rock, snow, sand, or asphalt onto terrain.",
    inputSchema: {
      type: "object",
      properties: {
        x: { type: "number" },
        z: { type: "number" },
        radius: { type: "number" },
        paint: { type: "string", enum: ["grass", "rock", "snow", "sand", "asphalt"] },
      },
      required: ["x", "z", "paint"],
    },
  },
  {
    name: "set_biome_rules",
    description: "Set elevation biome rules, including tree line and snow line.",
    inputSchema: {
      type: "object",
      properties: {
        treeLine: { type: "number" },
        snowLine: { type: "number" },
        amplitude: { type: "number" },
        waterLevel: { type: "number" },
        seed: { type: "number" },
      },
    },
  },
  {
    name: "add_water_source",
    description: "Place a water source that flows downhill along the steepest terrain descent and pools in basins.",
    inputSchema: { type: "object", properties: { x: { type: "number" }, z: { type: "number" }, flow: { type: "number" } }, required: ["x", "z"] },
  },
  { name: "create_snapshot", description: "Save a named world snapshot.", inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  { name: "list_snapshots", description: "List saved world snapshots.", inputSchema: { type: "object", properties: {} } },
  { name: "restore_snapshot", description: "Restore a named snapshot.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "undo", description: "Undo the last world mutation.", inputSchema: { type: "object", properties: {} } },
  { name: "redo", description: "Redo the last undone mutation.", inputSchema: { type: "object", properties: {} } },
  { name: "list_landmarks", description: "List named landmarks.", inputSchema: { type: "object", properties: {} } },
  { name: "list_teleport_destinations", description: "List safe teleport destinations for the active world.", inputSchema: { type: "object", properties: {} } },
  { name: "teleport_player", description: "Teleport connected players to a named destination on safe ground.", inputSchema: { type: "object", properties: { destinationId: { type: "string" } }, required: ["destinationId"] } },
  { name: "add_landmark", description: "Add a named landmark at world coordinates.", inputSchema: { type: "object", properties: { name: { type: "string" }, position: vec3 }, required: ["name", "position"] } },
  {
    name: "teleport_user",
    description: "Teleport connected sessions to a world coordinate or landmark.",
    inputSchema: { type: "object", properties: { position: vec3, landmarkId: { type: "string" } } },
  },
  { name: "get_pending_build_requests", description: "List pending in-world point-and-speak build requests.", inputSchema: { type: "object", properties: {} } },
  {
    name: "resolve_build_request",
    description: "Resolve or reject a pending build request.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, resolution: { type: "string" }, status: { type: "string", enum: ["resolved", "rejected"] } },
      required: ["id", "resolution"],
    },
  },
  {
    name: "apply_physical_force",
    description: "Apply a physical force to a world object. Damages, burns, or destroys it and returns debris.",
    inputSchema: {
      type: "object",
      properties: {
        objectId: { type: "string" },
        force: { type: "number" },
        kind: { type: "string", enum: ["impact", "punch", "kick", "throw", "blast", "slash", "heat", "crush"] },
        direction: vec3,
        point: vec3,
      },
      required: ["objectId", "force", "kind"],
    },
  },
  { name: "restore_destroyed_objects", description: "Restore every damaged or destroyed world object.", inputSchema: { type: "object", properties: {} } },
  {
    name: "get_vr_controller_config",
    description: "Return the active left and right VR controller bindings, tunable settings, and available actions.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_vr_controller_actions",
    description: "List supported VR controller inputs, actions, and tunable settings with plain descriptions.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_vr_controller_binding",
    description: "Rebind one VR controller input and broadcast the change live to active sessions.",
    inputSchema: {
      type: "object",
      properties: {
        hand: { type: "string", enum: ["left", "right"] },
        input: { type: "string", enum: ["trigger", "squeeze", "thumbstick_press", "a_button", "b_button", "x_button", "y_button", "thumbstick"] },
        action: { type: "string", enum: ["teleport", "move", "snap_turn", "smooth_turn", "interact_select", "destroy_impulse", "toggle_menu", "fly_up", "fly_down", "reset_ground", "none"] },
      },
      required: ["hand", "input", "action"],
    },
  },
  {
    name: "update_vr_controller_config",
    description: "Update multiple VR controller bindings and/or tunable settings and broadcast the change live.",
    inputSchema: {
      type: "object",
      properties: {
        left: { type: "object" },
        right: { type: "object" },
        settings: { type: "object" },
        bindings: { type: "array" },
      },
    },
  },
  {
    name: "reset_vr_controller_config",
    description: "Reset VR controller bindings and settings to defaults and broadcast the change live.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "capture_viewpoint",
    description: "Inspect the scene from a camera pose. Returns structured metadata and, when a client is connected, a rendered viewport snapshot.",
    inputSchema: {
      type: "object",
      properties: { position: vec3, lookAt: vec3, yaw: { type: "number" }, pitch: { type: "number" }, requestRender: { type: "boolean" } },
      required: ["position"],
    },
  },
  {
    name: "report_bug",
    description: "Capture a live session bug report, including an unsigned Quest browser. Optional description and sessionId. Fails if no live session is connected.",
    inputSchema: {
      type: "object",
      properties: { description: { type: "string" }, sessionId: { type: "string" } },
    },
  },
  {
    name: "list_bug_reports",
    description: "List saved bug report summaries, newest first.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_bug_report",
    description: "Return one saved bug report, including its screenshot when one was captured.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
];

function textResult(data: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data };
}

function bugResult(report: StoredBugReport) {
  const data = publicBugReport(report);
  const content: Array<Record<string, string>> = [{ type: "text", text: JSON.stringify(data, null, 2) }];
  if (report.screenshotJpeg) content.push({ type: "image", data: report.screenshotJpeg, mimeType: "image/jpeg" });
  return { content, structuredContent: data };
}

function asVec3(value: unknown, label: string): Vec3 {
  const v = value as Vec3;
  if (!v || typeof v.x !== "number" || typeof v.y !== "number" || typeof v.z !== "number") {
    throw new Error(`${label} must be {x,y,z}`);
  }
  return v;
}

export async function callTool(
  world: WorldEngine,
  name: string,
  args: Record<string, unknown>,
  hooks?: {
    teleport?: (position: Vec3 & { yaw?: number }) => void;
    capture?: (payload: unknown) => Promise<string | undefined>;
    library?: WorldLibrary;
    getPose?: () => { worldId: string; x: number; y: number; z: number; yaw: number; fx: number; fz: number; connected: boolean } | null;
    spawnInFront?: (args: Record<string, unknown>) => unknown;
    spawnComposite?: (args: Record<string, unknown>) => unknown;
    getVrConfig?: () => unknown;
    listVrActions?: () => unknown;
    setVrBinding?: (hand: unknown, input: unknown, action: unknown) => Promise<unknown> | unknown;
    updateVrConfig?: (patch: Record<string, unknown>) => Promise<unknown> | unknown;
    resetVrConfig?: () => Promise<unknown> | unknown;
    reportBug?: (args: { description?: string; sessionId?: string }) => Promise<StoredBugReport>;
    listBugReports?: () => unknown;
    getBugReport?: (id: string) => StoredBugReport;
  },
) {
  if (typeof args.worldId === "string" && hooks?.library && args.worldId !== hooks.library.activeId && name !== "open_world" && name !== "delete_world") {
    hooks.library.open(args.worldId);
  }
  switch (name) {
    case "list_worlds":
      return textResult({ activeId: hooks?.library?.activeId, worlds: hooks?.library?.list() ?? [] });
    case "create_world":
      return textResult(hooks?.library?.create(String(args.name ?? "New World"), String(args.preset ?? "starter-island")));
    case "open_world":
      return textResult(hooks?.library?.open(String(args.worldId)));
    case "close_world":
      return textResult(hooks?.library?.close());
    case "delete_world":
      return textResult(hooks?.library?.delete(String(args.worldId)));
    case "get_version":
      return textResult({ name: APP_NAME, version: APP_VERSION, schemaVersion: world.getState().schemaVersion, revision: world.revision });
    case "get_player_pose": {
      const pose = hooks?.getPose?.();
      if (!pose) return textResult({ connected: false, worldId: hooks?.library?.activeId ?? world.worldId });
      return textResult(pose);
    }
    case "spawn_in_front_of_player":
      return textResult(hooks?.spawnInFront?.(args));
    case "spawn_composite_object":
      return textResult(hooks?.spawnComposite?.(args));
    case "list_world_objects":
      return textResult({ count: world.objects.size, objects: [...world.objects.values()] });
    case "update_world_object": {
      const patch = (args.patch ?? {}) as Partial<WorldObject>;
      if (args.position) patch.position = asVec3(args.position, "position");
      return textResult(world.updateObject(String(args.id), patch));
    }
    case "remove_world_object":
      return textResult(world.deleteObject(String(args.id)));
    case "get_world_state":
      return textResult({ ...world.getState(), waterPaths: world.waterPaths() });
    case "list_objects": {
      const templateId = typeof args.templateId === "string" ? args.templateId : undefined;
      const objects = [...world.objects.values()].filter((object) => !templateId || object.templateId === templateId);
      return textResult({ count: objects.length, objects });
    }
    case "add_object":
      return textResult(world.addObject({
        templateId: String(args.templateId),
        name: typeof args.name === "string" ? args.name : undefined,
        position: asVec3(args.position, "position"),
        rotation: args.rotation as WorldObject["rotation"] | undefined,
        scale: args.scale as WorldObject["scale"] | undefined,
        props: (args.props as Record<string, unknown>) ?? undefined,
        anchor: args.anchor as WorldObject["anchor"] | undefined,
      }));
    case "update_object":
      return textResult(world.updateObject(String(args.id), (args.patch ?? {}) as Partial<WorldObject>));
    case "move_object":
      return textResult(world.moveObject(String(args.id), asVec3(args.position, "position"), args.rotation as WorldObject["rotation"] | undefined));
    case "delete_object":
      return textResult(world.deleteObject(String(args.id)));
    case "list_asset_templates":
      return textResult({ templates: [...world.templates.values()] });
    case "register_or_upgrade_template":
      return textResult(world.registerOrUpgradeTemplate(args.template as AssetTemplate));
    case "get_atmosphere": {
      const weather = normalizeWeather(world.environment.weather);
      return textResult(atmosphereSnapshot({
        timeOfDay: world.environment.timeOfDay,
        weather,
        targetWeather: weather,
        blend: 1,
        blendSeconds: 60,
        untilChange: 180,
        epoch: world.environment.atmosphereEpoch ?? 0,
      }));
    }
    case "set_atmosphere": {
      const patch: { timeOfDay?: number; weather?: Weather; sunElevation?: number } = {};
      if (typeof args.timeOfDay === "number") {
        patch.timeOfDay = ((args.timeOfDay % 24) + 24) % 24;
        patch.sunElevation = sunElevation(patch.timeOfDay);
      }
      if (typeof args.weather === "string") patch.weather = normalizeWeather(args.weather);
      return textResult(world.setEnvironment(patch));
    }
    case "set_environment":
      return textResult(world.setEnvironment(args));
    case "sculpt_terrain":
      return textResult(world.sculptTerrain(Number(args.x), Number(args.z), Number(args.radius ?? 6), Number(args.amount ?? 1.5), (args.mode as "raise" | "lower" | "smooth") ?? "raise"));
    case "paint_terrain":
      return textResult(world.paintTerrain(Number(args.x), Number(args.z), Number(args.radius ?? 5), args.paint as PaintKind));
    case "set_biome_rules":
      return textResult(world.setBiomeRules(args));
    case "add_water_source":
      return textResult(world.addWaterSource(Number(args.x), Number(args.z), Number(args.flow ?? 1)));
    case "create_snapshot":
      return textResult(world.createSnapshot(String(args.name ?? "snapshot")));
    case "list_snapshots":
      return textResult({ snapshots: world.listSnapshots() });
    case "restore_snapshot":
      return textResult((hooks?.library??world).restoreSnapshot(String(args.id)));
    case "undo":
      return textResult(world.undo());
    case "redo":
      return textResult(world.redo());
    case "list_landmarks":
      return textResult({ landmarks: [...world.landmarks.values()] });
    case "list_teleport_destinations": {
      const input = worldTeleportInput(world);
      return textResult({
        destinations: teleportDestinations(input).map((destination) => ({
          ...destination,
          arrival: resolveTeleport(destination, input),
        })),
      });
    }
    case "teleport_player": {
      const pose = teleportPoseFor(worldTeleportInput(world), String(args.destinationId ?? ""));
      hooks?.teleport?.(pose);
      return textResult({ teleported: true, destinationId: pose.id, name: pose.name, position: { x: pose.x, y: pose.y, z: pose.z }, yaw: pose.yaw });
    }
    case "add_landmark":
      return textResult(world.addLandmark(String(args.name), asVec3(args.position, "position")));
    case "teleport_user": {
      let position = args.position ? asVec3(args.position, "position") : undefined;
      if (!position && typeof args.landmarkId === "string") {
        const landmark = world.landmarks.get(args.landmarkId);
        if (!landmark) throw new Error("Landmark not found");
        position = landmark.position;
      }
      if (!position) throw new Error("position or landmarkId required");
      hooks?.teleport?.(position);
      return textResult({ teleported: true, position });
    }
    case "get_pending_build_requests":
      return textResult({ requests: [...world.buildRequests.values()].filter((item) => item.status === "pending") });
    case "resolve_build_request":
      return textResult(world.resolveBuildRequest(String(args.id), String(args.resolution), (args.status as "resolved" | "rejected") ?? "resolved"));
    case "apply_physical_force":
      return textResult(world.applyForce(String(args.objectId), {
        force: Number(args.force),
        kind: (args.kind as ForceInputKind) ?? "impact",
        direction: args.direction ? asVec3(args.direction, "direction") : undefined,
        point: args.point ? asVec3(args.point, "point") : undefined,
      }));
    case "restore_destroyed_objects":
      return textResult(world.restoreDestroyedObjects());
    case "get_vr_controller_config":
      return textResult(hooks?.getVrConfig?.() ?? {});
    case "list_vr_controller_actions":
      return textResult(hooks?.listVrActions?.() ?? {});
    case "set_vr_controller_binding":
      return textResult(await hooks?.setVrBinding?.(args.hand, args.input, args.action));
    case "update_vr_controller_config":
      return textResult(await hooks?.updateVrConfig?.(args));
    case "reset_vr_controller_config":
      return textResult(await hooks?.resetVrConfig?.());
    case "capture_viewpoint": {
      const summary = world.captureViewpoint({
        position: asVec3(args.position, "position"),
        lookAt: args.lookAt ? asVec3(args.lookAt, "lookAt") : undefined,
        yaw: typeof args.yaw === "number" ? args.yaw : undefined,
        pitch: typeof args.pitch === "number" ? args.pitch : undefined,
      });
      let imageDataUrl: string | undefined;
      if (args.requestRender !== false && hooks?.capture) {
        imageDataUrl = await hooks.capture(summary.camera);
      }
      return textResult({ ...summary, imageDataUrl: imageDataUrl ?? null, rendered: Boolean(imageDataUrl) });
    }
    case "report_bug": {
      if (!hooks?.reportBug) throw new Error("No live session is connected");
      const report = await hooks.reportBug({
        description: typeof args.description === "string" ? args.description : undefined,
        sessionId: typeof args.sessionId === "string" ? args.sessionId : undefined,
      });
      return bugResult(report);
    }
    case "list_bug_reports":
      return textResult(hooks?.listBugReports?.() ?? { count: 0, reports: [] });
    case "get_bug_report": {
      if (!hooks?.getBugReport) throw new Error("Bug report not found");
      return bugResult(hooks.getBugReport(String(args.id ?? "")));
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

export function mcpInitialize(protocolVersion?: string) {
  const supported = ["2025-03-26", "2025-06-18", "2025-11-25"];
  const version = protocolVersion && supported.includes(protocolVersion) ? protocolVersion : "2025-03-26";
  return {
    protocolVersion: version,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: "quest-xr-world", title: APP_NAME, version: APP_VERSION },
    instructions: "Live-control the Quest 3 XR world. Object coordinates persist in schemaVersion 1 storage.",
  };
}
