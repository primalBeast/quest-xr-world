export async function resolve(specifier, context, next) {
  const blocked =
    specifier === "vite" ||
    specifier === "better-sqlite3" ||
    specifier === "ws" ||
    specifier === "@electric-sql/pglite" ||
    specifier.includes("better-sqlite3") ||
    specifier.includes("@electric-sql/pglite") ||
    specifier.includes("/vite/") ||
    specifier.endsWith("/sqlite.ts") ||
    specifier.endsWith("/sqlite.js");
  if (blocked) throw new Error(`forbidden import: ${specifier}`);
  return next(specifier, context);
}
