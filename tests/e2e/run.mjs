// Planum end to end, in a real browser against the production server (server/server.mjs) and a
// fresh build.
//
//   node tests/e2e/run.mjs [--no-build] [--headed] [--grep words] [--part 1/2] [--port N] [--base URL] [--ignore regex] [--record]
//
// --part runs one share of the tests, so several can go at once, each on its own port.
//
// Every test (tests/e2e/tests.mjs) runs in a browser context of its own, and fails, on top of its own
// asserts, when the page logs an error or asks anything of another origin. --base runs the same
// tests against a server that's already up, and --ignore leaves out known page errors of that one.
// --record writes fixtures/current.json from the app as it
// is, for a later version to prove it still reads it.
// Locally only: CI runs the unit tests and the server's smoke test.

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { record, tests } from "./tests.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i > -1 ? args[i + 1] : fallback;
};
const port = Number(option("--port", 3114));
const base = option("--base", `http://localhost:${port}`);
const grep = option("--grep", "");
const [part, parts] = option("--part", "1/1").split("/").map(Number);
const ignore = option("--ignore") ? new RegExp(option("--ignore")) : null;
const WORKERS = 4;

let child = null;
if (!option("--base")) {
  if (!flag("--no-build")) {
    const { build } = await import("vite");
    await build({ root, logLevel: "warn" });
  }
  child = spawn(process.execPath, ["server/server.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(port), PLANUM_CENSUS: "" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) break;
    } catch {
      // Not up yet.
    }
    if (i > 100) throw new Error("The server did not start");
    await new Promise((r) => setTimeout(r, 100));
  }
}

const browser = await chromium.launch({
  headless: !flag("--headed"),
  // WebGL without a GPU, for the 3D view.
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

let failed = 0;
async function run(name, test) {
  const problems = [];
  const contexts = [];
  const t = {
    base,
    problems,
    async page(options = {}) {
      const { storage, ...rest } = options;
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        acceptDownloads: true,
        ...rest,
      });
      contexts.push(context);
      // Once per context, so a reload keeps what the app wrote.
      await context.addInitScript((data) => {
        if (localStorage.getItem("e2e")) return;
        localStorage.setItem("e2e", "1");
        localStorage.setItem("planner-tour-v1-done", "1");
        for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
      }, storage ?? {});
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(`console: ${m.text()}`);
      });
      page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
      page.on("request", (r) => {
        const url = r.url();
        if (!url.startsWith(base) && !/^(data|blob):/.test(url)) {
          problems.push(`asked another origin: ${url}`);
        }
      });
      return page;
    },
  };
  const started = Date.now();
  try {
    await test(t);
    const left = problems.filter((p) => !ignore?.test(p));
    if (left.length) throw new Error(left.join("\n"));
    console.log(`ok   ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    failed++;
    const text = String(error.stack ?? error)
      .split("\n")
      .slice(0, 12)
      .join("\n     ");
    console.log(`FAIL ${name}\n     ${text}`);
  } finally {
    for (const c of contexts) await c.close();
  }
}

try {
  const queue = flag("--record")
    ? [["record fixtures/current.json", record]]
    : Object.entries(tests)
        .filter(([name]) => name.includes(grep))
        .filter((_, i) => i % parts === part - 1);
  // The browser draws 3D for all its pages on one software renderer: two at once wait for each other
  // until they time out. So the 3D tests take turns, on a worker of their own.
  const isHeavy = ([name]) => name.includes("3D");
  const work = async (list) => {
    for (let next = list.shift(); next; next = list.shift()) await run(...next);
  };
  const light = queue.filter((entry) => !isHeavy(entry));
  await Promise.all([
    work(queue.filter(isHeavy)),
    ...Array.from({ length: WORKERS - 1 }, () => work(light)),
  ]);
} finally {
  await browser.close();
  child?.kill("SIGTERM");
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
