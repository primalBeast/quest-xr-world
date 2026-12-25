export type BuildTool = "select" | "place" | "raise" | "lower" | "carve" | "paint" | "water" | "speak";

const VR: Record<BuildTool, string> = {
  select: "Select: aim at an object and pull either trigger to grab and select it.",
  place: "Place: aim at the ground and pull either trigger to put the selected template there.",
  raise: "Aim at ground: hold trigger + push/pull right stick to raise/lower.",
  lower: "Lower: aim at the ground and pull either trigger to lower the terrain.",
  carve: "Aim at ground: hold trigger + push stick to carve valleys, pull to fill.",
  paint: "Paint: aim at the ground and pull either trigger to paint with the selected paint.",
  water: "Water: aim at the ground and pull either trigger to add a water source.",
  speak: "Speak: aim at the ground, pull either trigger, then say what to build.",
};

const DESKTOP: Record<BuildTool, string> = {
  select: "Select: click an object, then drag to move it. Delete, Duplicate, and Ground use the selection.",
  place: "Place: click the ground to put the selected template there.",
  raise: "Raise/Lower: click the ground to raise it. Use Lower to lower it.",
  lower: "Lower: click the ground to lower the terrain.",
  carve: "Carve: click to cut valleys, canyons, or river beds. Shift+click fills the cut.",
  paint: "Paint: click the ground to paint with the selected paint.",
  water: "Water: click the ground to add a water source.",
  speak: "Speak: click the ground, say or type what to build, then Queue build request.",
};

export function toolHint(tool: string, surface: "vr" | "desktop"): string {
  const table = surface === "vr" ? VR : DESKTOP;
  return table[tool as BuildTool] ?? table.select;
}

export function terrainAim<T>(ground: T | null, hit: T | null): T | null {
  return ground ?? hit;
}
