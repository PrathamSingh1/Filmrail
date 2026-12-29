import { copyFile, cp, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
if (process.platform !== "win32" || process.arch !== "x64")
  throw Error("Build on Windows x64");
await mkdir("release", { recursive: true });
// A fresh staging directory keeps upgrades from overwriting a live installation.
const target = await mkdtemp(resolve("release/Filmrail-"));
const stage = async (path, to = path) =>
  cp(path, join(target, to), { recursive: true });
for (const name of [
  "Filmrail.exe",
  "Microsoft.Web.WebView2.Core.dll",
  "Microsoft.Web.WebView2.WinForms.dll",
  "WebView2Loader.dll",
]) {
  await stage("desktop/bin/" + name, name);
}
for (const path of [
  "desktop/dist",
  "daemon/src",
  "shared/src",
  "core/package.json",
  "core/package-lock.json",
  "core/style-skills",
  "core/analysis/analyze.py",
  "core/analysis/setup.py",
  "core/analysis/style.py",
  "core/analysis/compose.py",
  "core/prisma",
  "README.md",
]) {
  await stage(path);
}
for (const dir of [
  "config",
  "generated",
  "handler",
  "lib",
  "middleware",
  "repository",
  "routes",
  "server",
  "services",
  "validation",
]) {
  await stage("core/dist/src/" + dir);
}
await copyFile(process.execPath, join(target, "node.exe"));
await writeFile(join(target, "core/.env.example"), "DATABASE_URL=\r\n");
execFileSync(
  "cmd.exe",
  ["/d", "/c", "npm ci --omit=dev --ignore-scripts --no-audit --no-fund"],
  { cwd: join(target, "core"), stdio: "inherit" },
);
const zip = target + "-win-x64.zip";
execFileSync("tar.exe", ["-a", "-cf", zip, "-C", target, "."]);
console.log(zip);
