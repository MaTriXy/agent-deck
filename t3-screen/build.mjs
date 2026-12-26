#!/usr/bin/env node
/**
 * Builds the custom screen on this computer from T3 Code's public source.
 *
 *   node t3-screen/build.mjs            build for the T3 version in T3_VERSION
 *   node t3-screen/build.mjs --t3 TAG   try another T3 release tag
 *
 * Unofficial. Not affiliated with, endorsed by or maintained by T3 Tools, Inc.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.join(HERE, ".t3code");
const SETTINGS = path.join(HERE, "settings.ts");
const CUSTOM = path.join(SOURCE, "apps/web/src/custom");
const REPO = "https://github.com/pingdotgg/t3code.git";

const run = (cwd, command, args, env = process.env) =>
  execFileSync(command, args, { cwd, env, stdio: "inherit" });
const read = (cwd, command, args) => execFileSync(command, args, { cwd, encoding: "utf8" }).trim();
const stop = (message) => {
  console.error(`\n${message}`);
  process.exit(1);
};

const asked = process.argv.indexOf("--t3");
/** Every release that is the same code. */
const versions =
  asked === -1 ? fs.readFileSync(path.join(HERE, "T3_VERSION"), "utf8").trim().split(/\s+/u) : [process.argv[asked + 1]];
const [tag] = versions;
if (!tag) stop("Give a T3 release tag after --t3.");

if (!fs.existsSync(SETTINGS)) {
  fs.copyFileSync(path.join(HERE, "custom/settings.example.ts"), SETTINGS);
  stop(`Put your name, GitHub account and machines in ${SETTINGS}, then run this again.`);
}

if (process.platform === "darwin") {
  const installed = ["T3 Code (Nightly)", "T3 Code"].flatMap((name) => {
    const plist = `/Applications/${name}.app/Contents/Info.plist`;
    return fs.existsSync(plist) ? [read(HERE, "defaults", ["read", plist, "CFBundleShortVersionString"])] : [];
  });
  if (installed.length > 0 && !installed.some((version) => versions.includes(`v${version}`))) {
    console.warn(`Your T3 Code is ${installed.join(" and ")}, and this builds for ${tag}. If something looks wrong, add --t3 v${installed[0]}.`);
  }
}

console.log(`\n1/4  Getting T3 Code ${tag}`);
if (!fs.existsSync(path.join(SOURCE, ".git"))) {
  fs.mkdirSync(SOURCE, { recursive: true });
  run(SOURCE, "git", ["init", "--quiet"]);
  run(SOURCE, "git", ["remote", "add", "origin", REPO]);
}
run(SOURCE, "git", ["fetch", "--quiet", "--depth", "1", "origin", "tag", tag, "--no-tags"]);
// .t3code belongs to this script, so earlier patches in it are thrown away.
run(SOURCE, "git", ["checkout", "--quiet", "--force", "--detach", tag]);
run(SOURCE, "git", ["clean", "--quiet", "-fd", "apps/web/src"]);

console.log("2/4  Adding the custom screen");
try {
  run(SOURCE, "git", ["apply", "--whitespace=nowarn", path.join(HERE, "t3.patch")]);
} catch {
  stop(`This version of T3 Code changed the places the screen plugs into. Ask an agent to update t3-screen/t3.patch for ${tag}.`);
}
fs.cpSync(path.join(HERE, "custom"), CUSTOM, { recursive: true });
fs.copyFileSync(SETTINGS, path.join(CUSTOM, "settings.ts"));

console.log("3/4  Installing what T3 Code needs (the first time takes a while)");
const { packageManager } = JSON.parse(fs.readFileSync(path.join(SOURCE, "package.json"), "utf8"));
const web = JSON.parse(fs.readFileSync(path.join(SOURCE, "apps/web/package.json"), "utf8")).name;
run(SOURCE, "npx", ["--yes", packageManager, "install", "--frozen-lockfile", "--filter", `${web}...`, "--filter", "."]);

console.log("4/4  Building");
const env = { ...process.env };
delete env.VITE_HTTP_URL;
delete env.VITE_WS_URL;
run(path.join(SOURCE, "apps/web"), path.join(SOURCE, "node_modules/.bin/vp"), ["build"], env);

console.log(`
Done. In T3 Code, choose View → Use Custom Frontend… and give it this folder:

  ${path.join(SOURCE, "apps/web/dist")}

Then choose Trust and Use. View → Restore Bundled Frontend brings the normal screen back.`);
