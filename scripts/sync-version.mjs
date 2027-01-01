import { readFileSync, writeFileSync } from "node:fs";

const versionSource = readFileSync("src/shared/version.ts", "utf8");
const version = versionSource.match(/APP_VERSION = "([^"]+)"/)?.[1];
const name = versionSource.match(/APP_NAME = "([^"]+)"/)?.[1];
if (!version || !name) throw new Error("APP_VERSION and APP_NAME are required");

function write(path, next) {
  let previous = "";
  try { previous = readFileSync(path, "utf8"); } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (previous !== next) writeFileSync(path, next);
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
pkg.version = version;
write("package.json", `${JSON.stringify(pkg, null, 2)}\n`);

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
lock.version = version;
if (lock.packages?.[""]) lock.packages[""].version = version;
write("package-lock.json", `${JSON.stringify(lock, null, 2)}\n`);

write("index.html", readFileSync("index.html", "utf8").replace(
  /<span id="version-badge" class="badge">v[^<]*<\/span>/,
  `<span id="version-badge" class="badge">v${version}</span>`,
));

write("README.md", readFileSync("README.md", "utf8").replace(
  /Current version: \*\*[^*]+\*\*/,
  `Current version: **${version}**`,
));

let spec = readFileSync("APP_SPEC.md", "utf8");
spec = spec.replace(/as it exists at version \*\*[^*]+\*\*/, `as it exists at version **${version}**`);
spec = spec.replace(/This specification describes `[^`]+`/, `This specification describes \`${version}\``);
spec = spec.replace(/APP_VERSION = "[^"]+"/, `APP_VERSION = "${version}"`);
spec = spec.replace(/the product as of `[^`]+`/, `the product as of \`${version}\``);
write("APP_SPEC.md", spec);

write("public/manifest.webmanifest", `${JSON.stringify({
  name,
  short_name: "Quest XR",
  description: "Stereoscopic WebXR world for Meta Quest 3.",
  start_url: "/",
  display: "standalone",
  background_color: "#0c1016",
  theme_color: "#0c1016",
  version,
}, null, 2)}\n`);

console.log(`version: ${version}`);
