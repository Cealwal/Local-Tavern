/**
 * Builds a standalone Windows executable (dist/LocalTavern.exe) using Node.js 20+ SEA (Single Executable Application).
 * Zero external dependencies needed!
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const distDir = join(root, "dist");
mkdirSync(distDir, { recursive: true });

// Thin launcher script embedded into the SEA exe: imports server.mjs directly in-process (no external Node required) and opens the browser.
const launcherCode = `
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

const exeDir = path.dirname(process.execPath);
const serverPath = fs.existsSync(path.join(exeDir, "server.mjs"))
  ? path.join(exeDir, "server.mjs")
  : path.join(exeDir, "..", "server.mjs");

if (!fs.existsSync(serverPath)) {
  console.error("Local Tavern: server.mjs not found next to LocalTavern.exe!");
  process.exit(1);
}

const port = process.env.LT_PORT || process.env.CT_PORT || "3030";
console.log("Launching Local Tavern on http://127.0.0.1:" + port + " ...");
if (process.platform === "win32" && process.env.LT_NO_BROWSER !== "1") {
  spawn("cmd", ["/c", "start", "", "http://127.0.0.1:" + port], { detached: true, stdio: "ignore" }).unref();
}

process.chdir(path.dirname(serverPath));
import(pathToFileURL(serverPath).href).catch((err) => {
  console.error("Failed to start Local Tavern:", err);
  process.exit(1);
});
`;

const launcherPath = join(distDir, "sea-launcher.cjs");
const seaConfigPath = join(distDir, "sea-config.json");
const blobPath = join(distDir, "sea-prep.blob");
const exeOut = join(distDir, "LocalTavern.exe");

writeFileSync(launcherPath, launcherCode, "utf-8");
writeFileSync(
  seaConfigPath,
  JSON.stringify({ main: launcherPath, output: blobPath, disableExperimentalSEAWarning: true }, null, 2),
  "utf-8"
);

console.log("[1/3] Generating Node.js SEA blob...");
execFileSync(process.execPath, ["--experimental-sea-config", seaConfigPath], { stdio: "inherit" });

console.log("[2/3] Copying Node runtime to dist/LocalTavern.exe...");
copyFileSync(process.execPath, exeOut);

console.log("[3/3] Injecting SEA blob via postject (npx)...");
try {
  execFileSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["--yes", "postject", exeOut, "NODE_SEA_BLOB", blobPath, "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2"],
    { stdio: "inherit", shell: process.platform === "win32" }
  );
  console.log("\n[OK] Built standalone executable:", exeOut);
} finally {
  for (const tmp of [launcherPath, seaConfigPath, blobPath]) {
    if (existsSync(tmp)) rmSync(tmp, { force: true });
  }
}
