import { build } from "../desktop/node_modules/esbuild/lib/main.js";
import { cp, copyFile, mkdir } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await build({
  entryPoints: ["src/pages/layout.tsx"],
  bundle: true,
  outfile: "dist/studio.js",
  minify: true,
  jsx: "automatic",
  target: "chrome120",
  external: ["/*.woff2"],
  define: { "process.env.NODE_ENV": '"production"' },
});
await cp("public", "dist", { recursive: true });
await copyFile("index.html", "dist/index.html");
for (const [name, font] of [
  ["sans", "Geist"],
  ["mono", "GeistMono"],
]) {
  await copyFile(
    "node_modules/geist/dist/fonts/geist-" +
      name +
      "/" +
      font +
      "-Variable.woff2",
    "dist/" + name + ".woff2",
  );
}
