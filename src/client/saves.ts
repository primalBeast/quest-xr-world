export interface SaveMeta {
  id: string;
  name: string;
  createdAt: string;
}

export function slotStamp(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function slotLabel(slot: string, save?: SaveMeta | null): string {
  return save ? `${slot} · ${slotStamp(save.createdAt)}` : `${slot} · Empty`;
}

export function slotSave(saves: SaveMeta[], slot: string): SaveMeta | undefined {
  return saves.find((save) => save.name === slot);
}
