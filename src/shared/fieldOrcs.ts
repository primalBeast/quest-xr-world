import { baradDurWorld } from "./baradDur.ts";
import { blackGateWorld } from "./blackGate.ts";
import { helmsWorld } from "./helmsDeep.ts";
import { isengardWorld } from "./isengard.ts";
import { generateOrcAppearance, MORDOR_ORCS, type OrcKind, type OrcProfile, type OrcRole } from "./mordorOrcs.ts";

type Post = {
  place: string;
  name: string;
  kind: OrcKind;
  role: OrcRole;
  x: number;
  z: number;
  whiteHand?: boolean;
};

const post = (place: string, name: string, kind: OrcKind, role: OrcRole, x: number, z: number, whiteHand = false): Post =>
  ({ place, name, kind, role, x, z, whiteHand });

const isengard = (x: number, z: number) => isengardWorld({ x, z });
const helms = (x: number, z: number) => helmsWorld({ x, z });
const gate = (x: number, z: number) => blackGateWorld({ x, z });
const barad = (x: number, z: number) => baradDurWorld({ x, z });

// Posted only where the books and films put orcs, and only at places this
// Middle-earth preset already has. Moria and Amon Hen are not in the world.
// Weathertop is a Ringwraith camp, so it stays empty. Fangorn's interior,
// the Shire, Rivendell and Bree stay empty.
const posts: Post[] = [
  post("Isengard", "Mauhur", "uruk", "smith", isengard(-14, 46).x, isengard(-14, 46).z, true),
  post("Isengard", "Ugluk", "uruk", "guard", isengard(14, 42).x, isengard(14, 42).z, true),
  post("Isengard", "Lugdush", "uruk", "hauler", isengard(-18, -36).x, isengard(-18, -36).z, true),
  post("Isengard", "Mauhud", "uruk", "sharpener", isengard(16, -28).x, isengard(16, -28).z, true),
  post("Helm's Deep", "Sharku", "uruk", "guard", helms(-24, -28).x, helms(-24, -28).z, true),
  post("Helm's Deep", "Gorulf", "uruk", "brawler", helms(-10, -34).x, helms(-10, -34).z, true),
  post("Helm's Deep", "Ufthak", "uruk", "guard", helms(13, -41).x, helms(13, -41).z, true),
  post("Helm's Deep", "Radbug", "uruk", "patrol", helms(16, -26).x, helms(16, -26).z, true),
  post("Fangorn edge", "Grishnakh", "uruk", "guard", -292, 1412, true),
  post("Fangorn edge", "Snaga", "tracker", "patrol", -274, 1424, true),
  post("Fangorn edge", "Mauhúr", "uruk", "patrol", -308, 1418, true),
  post("Cirith Ungol", "Shagrat", "mordor-orc", "guard", 3836, 3484),
  post("Cirith Ungol", "Gorbag", "mordor-orc", "guard", 3864, 3486),
  post("Cirith Ungol", "Lagduf", "snaga", "patrol", 3848, 3476),
  post("Cirith Ungol", "Muzgash", "mordor-orc", "guard", 3866, 3510),
  post("Minas Morgul", "Guritz", "mordor-orc", "guard", 2910, 3420),
  post("Minas Morgul", "Dushgoi", "tracker", "guard", 2948, 3422),
  post("Minas Morgul", "Yagul", "mordor-orc", "guard", 2908, 3390),
  post("Osgiliath", "Gothmog", "mordor-orc", "guard", 2586, 3620),
  post("Osgiliath", "Shagram", "mordor-orc", "patrol", 2588, 3628),
  post("Osgiliath", "Ufthak East", "snaga", "hauler", 2576, 3654),
  post("Osgiliath", "Muzgash East", "mordor-orc", "guard", 2598, 3612),
  post("Black Gate", "Gorbag Gate", "mordor-orc", "guard", gate(-18, 10).x, gate(-18, 10).z),
  post("Black Gate", "Shagrat Gate", "mordor-orc", "guard", gate(18, 10).x, gate(18, 10).z),
  post("Black Gate", "Lagduf Gate", "uruk", "guard", gate(-32, 16).x, gate(-32, 16).z),
  post("Black Gate", "Radbug Gate", "mordor-orc", "guard", gate(32, 16).x, gate(32, 16).z),
  post("Barad-dûr", "Lugburz", "mordor-orc", "guard", barad(-16, 90).x, barad(-16, 90).z),
  post("Barad-dûr", "Durbagh", "uruk", "guard", barad(16, 90).x, barad(16, 90).z),
  post("Barad-dûr", "Nazgul-hai", "mordor-orc", "patrol", barad(-22, 98).x, barad(-22, 98).z),
  post("Pelennor", "Gothmog Siege", "mordor-orc", "guard", 2462, 3418),
  post("Pelennor", "Gorbag Siege", "uruk", "brawler", 2478, 3466),
  post("Pelennor", "Shagrat Siege", "mordor-orc", "guard", 2492, 3438),
  post("Pelennor", "Ufthak Siege", "snaga", "hauler", 2456, 3490),
];

export const FIELD_ORCS: readonly OrcProfile[] = posts.map((entry, index) => {
  const seed = 100 + index;
  const appearance = generateOrcAppearance(seed, { kind: entry.kind });
  if (entry.whiteHand) appearance.warPaint = true;
  if (entry.place === "Isengard" || entry.place === "Helm's Deep" || entry.place === "Fangorn edge") {
    appearance.armourTint = 0x3a332c;
  }
  return {
    id: "field-" + index,
    name: entry.name,
    seed,
    kind: entry.kind,
    role: entry.role,
    band: 10 + index,
    camp: { x: entry.x, z: entry.z },
    appearance,
    stationed: true,
    place: entry.place,
  };
});

export const FIELD_ORC_COUNTS = posts.reduce<Record<string, number>>((counts, entry) => {
  counts[entry.place] = (counts[entry.place] ?? 0) + 1;
  return counts;
}, {});

export function orcProfile(index: number) {
  return index < MORDOR_ORCS.length ? MORDOR_ORCS[index] : FIELD_ORCS[index - MORDOR_ORCS.length];
}

export function isFieldOrcWalkable(profile: OrcProfile, x: number, z: number, height: (x: number, z: number) => number) {
  if (Math.hypot(x - profile.camp.x, z - profile.camp.z) > 16) return false;
  const y = height(x, z);
  if (!(y > 1)) return false;
  const dx = Math.max(Math.abs(height(x + 3, z) - y), Math.abs(height(x - 3, z) - y));
  const dz = Math.max(Math.abs(height(x, z + 3) - y), Math.abs(height(x, z - 3) - y));
  return Math.hypot(dx, dz) <= 3 * 0.72;
}
