import { cafeDesigns } from "./cafe.ts";
import { dragonRecipe } from "./composite.ts";
import { market } from "./market.ts";
import type { AssetTemplate } from "./schema.ts";
import { DEFAULT_TEMPLATES, FESTIVE_TEMPLATES, SANTA_TEMPLATE } from "./templates.ts";

export function design(id: string, name: string, color = "#ae8248"): AssetTemplate {
  return { id, name, color, version: 1, category: "prop", movable: true, interactive: false,
    roughness: .7, metalness: 0, lod: [{ level: 0, maxDistance: 100, primitive: "box" }] };
}

const houses = ["Lingonberry Lodge", "Evergreen House", "Frostflower", "Gingerbread Bakery", "Starlight Clock House"];
export const devices = ["Gravity", "Torch", "Pulse", "Igniter", "Rocket Launcher"] as const;
export const catalog = [
  ...DEFAULT_TEMPLATES, ...FESTIVE_TEMPLATES, SANTA_TEMPLATE,
  design("festival-fir", "Village Christmas Tree", "#306648"),
  design("tuft", "Meadow Grass"), design("flower", "Buttercup"), design("pebble", "Pebble"),
  design("village-grey", "Grey Alien", "#989e99"),
  { ...design("dragon", "Dragon"), parts: dragonRecipe() },
  ...houses.map((name,i) => design("lodge-"+i, name)),
  ...market.map((s,i) => design("booth-"+i, s.name+" Stall")),
  ...market.map((s,i) => design("worker-"+i, ["Cinnamon","Tinker","Opal","Wick"][i]+" · "+s.name)),
  design("rowboat", "Rowboat"),
  design("campfire", "Village Fire Pit"), design("village-lamp", "Village Lamp"),
  ...cafeDesigns.map(([id,name])=>design(id,name,"#bd673f")),
  ...devices.map((name,i) => design("display-"+i, i === 0 ? "Gravity Gun" : name)),
];
const departments = [
  ["Plants","pine-tree","oak-tree","festival-fir","tuft","flower"],
  ["Animals","starlight-stag","dragon"],
  ["Intelligent Beings","starlight-lantern","starlight-gift","starlight-rowan","starlight-rowan-v2","starlight-rowan-v3","starlight-rowan-v4","santa_claus","village-grey", ...market.map((_,i)=>"worker-"+i)],
  ["Tools & Lights","display-0","display-1","lantern","village-lamp","campfire","switch"],
  ["Weapons","display-2","display-3","display-4"],
  ["Buildings","cabin",...houses.map((_,i)=>"lodge-"+i),"dock","door"],
  ["Market", ...market.map((_,i)=>"booth-"+i)],
  ["Props","granite-rock","crate","pebble","rowboat"],
  ["Holly Lane",...cafeDesigns.map(([id])=>id)],
  ["Custom Designs"],
];

export function shelves(templates: AssetTemplate[]) {
  const remaining = new Map(templates.map(t=>[t.id,t]));
  remaining.delete("custom_composite");
  remaining.delete("mordor-orc");
  remaining.delete("shire-gandalf");
  return departments.map(([name,...ids])=>{
    const items: AssetTemplate[] = [];
    for (const id of ids) {
      const t = remaining.get(id);
      if (t) items.push(t);
      remaining.delete(id);
    }
    if (!ids.length) items.push(...remaining.values());
    return {name, items};
  }).filter(group=>group.items.length)
    // Append the new bays beyond existing custom exhibits in upgraded malls.
    .sort((a,b)=>Number(a.name==="Holly Lane")-Number(b.name==="Holly Lane"));
}

// Both the persistent exhibits and their architecture use these aisle coordinates.
export function layout(templates: AssetTemplate[]) {
  let z = 15;
  return shelves(templates).map(({name,items})=>{
    const start = z;
    const bays = items.map((item,i)=>{
      const side = i%2 ? 1 : -1;
      return {item, x: side*(name==="Holly Lane" || name==="Buildings" || name==="Plants" || name==="Custom Designs" ? 7 : 4.5),
        z: start + Math.floor(i/2)*9, yaw: -side*Math.PI/2};
    });
    z += Math.ceil(items.length/2)*9;
    return {name,start,bays};
  });
}
