import { build } from "esbuild";
import {
  mkdir,
  readFile,
  readdir,
  writeFile,
  copyFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname, join } from "node:path";

const pkg = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const outdir = resolve("dist", "v" + pkg.version);
await mkdir(outdir, { recursive: true });
const common = {
  entryPoints: ["src/index.tsx"],
  bundle: true,
  platform: "browser",
  format: "iife",
  target: ["es2022"],
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".css": "text" },
  legalComments: "inline",
  metafile: true,
  banner: {
    js:
      "/*! Focus Chat v" +
      pkg.version +
      " | Apache-2.0 | https://github.com/inhotel-io/agent-extensions */",
  },
};
let bundled;
const runtimeName = "focus-chat-runtime-v" + pkg.version + ".min.js";
const runtime = await build({
  ...common,
  entryPoints: ["src/overlay.tsx"],
  minify: true,
  globalName: "__InhotelFocusChatRuntime_" + pkg.version.replaceAll(".", "_"),
  outfile: resolve(outdir, runtimeName),
});
for (const minify of [false, true]) {
  const result = await build({
    ...common,
    minify,
    outfile: resolve(outdir, "focus-chat" + (minify ? ".min" : "") + ".js"),
  });
  if (!minify) bundled = { inputs: { ...result.metafile.inputs, ...runtime.metafile.inputs } };
}
for (const file of ["LICENSE", "NOTICE"])
  await copyFile(file, resolve(outdir, file));
// Locate the nearest named npm manifest for each bundled input. Preserve
// licenses for transitively bundled packages as well as direct dependencies.
const packages = new Map();
for (const input of Object.keys(bundled.inputs)) {
  if (!input.includes("node_modules/")) continue;
  let directory = dirname(resolve(input));
  while (directory.includes("node_modules/")) {
    try {
      const dependency = JSON.parse(
        await readFile(join(directory, "package.json"), "utf8"),
      );
      if (dependency.name && dependency.version) {
        packages.set(dependency.name + "@" + dependency.version, {
          directory,
          dependency,
        });
        break;
      }
    } catch {
      /* keep walking until a package manifest is found */
    }
    directory = dirname(directory);
  }
}
let notices = await readFile("THIRD_PARTY_NOTICES.md", "utf8");
for (const [name, { directory, dependency }] of [...packages].sort(([a], [b]) =>
  a.localeCompare(b, "en"),
)) {
  notices +=
    "\n## " +
    name +
    "\n\nDeclared license `" +
    (dependency.license || "See package notice") +
    "`\n";
  for (const filename of (await readdir(directory))
    .filter((file) => /^(license|licence|notice|copying)(\.|$)/i.test(file))
    .sort()) {
    notices +=
      "\n### " +
      filename +
      "\n\n" +
      (await readFile(join(directory, filename), "utf8")) +
      "\n";
  }
}
await writeFile(resolve(outdir, "THIRD_PARTY_NOTICES.md"), notices);
const files = {};
await copyFile(
  "vendor/shared-chat/shared-chat.upstream.json",
  resolve(outdir, "shared-chat.upstream.json"),
);
for (const name of [
  "focus-chat.js",
  "focus-chat.min.js",
  runtimeName,
  "LICENSE",
  "NOTICE",
  "THIRD_PARTY_NOTICES.md",
  "shared-chat.upstream.json",
]) {
  files[name] = createHash("sha256")
    .update(await readFile(resolve(outdir, name)))
    .digest("hex");
}
const shared = JSON.parse(
  await readFile("vendor/shared-chat/shared-chat.upstream.json", "utf8"),
);
await writeFile(
  resolve(outdir, "manifest.json"),
  JSON.stringify(
    {
      version: pkg.version,
      sharedChat: shared.version,
      react: pkg.dependencies.react,
      typescript: pkg.devDependencies.typescript,
      files,
    },
    null,
    2,
  ) + "\n",
);
