export function isMallDisplay(id: string | null | undefined, preset?: string): boolean {
  return preset === "object-mall" && Boolean(id?.startsWith("exhibit-"));
}
