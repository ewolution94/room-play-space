import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http, { type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
// @ts-expect-error: a plain .mjs module shared with the production server
import { createFeedback } from "../server/feedback.mjs";

// The forwarder's own behaviour is tested where it lives, in Folio; here, that Planum's is set up right.
const serve = async (listener: RequestListener) => {
  const server = http.createServer(listener).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
};

describe("the feedback button", () => {
  const got: { url?: string; site?: unknown; body: string }[] = [];
  let dashboard: Awaited<ReturnType<typeof serve>>;
  let app: Awaited<ReturnType<typeof serve>>;
  before(async () => {
    dashboard = await serve((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        got.push({ url: req.url, site: req.headers["x-site"], body });
        res.writeHead(200, { etag: '"1"' }).end("{}");
      });
    });
    const feedback = createFeedback({ target: dashboard.url, site: "planum" });
    app = await serve(async (req, res) => {
      if (!(await feedback(req, res))) res.writeHead(418).end();
    });
  });
  after(() => [dashboard, app].forEach(({ server }) => server.close()));

  test("a report reaches Dashboard under Planum's name", async () => {
    const report = JSON.stringify({ kind: "idea", text: "Stairs" });
    const headers = { "content-type": "application/json" };
    const res = await fetch(`${app.url}/_f`, { method: "POST", headers, body: report });
    assert.equal(res.status, 200);
    assert.deepEqual(got.at(-1), { url: "/v1/feedback", site: "planum", body: report });
  });

  test("nothing else is touched", async () => {
    assert.equal((await fetch(`${app.url}/dashboard`)).status, 418);
  });

  test("the app's own sheet is defined before the script's older one can be", () => {
    // Otherwise the settings' pages break on a phone (2026-12-23).
    const first = /^import "([^"]+)";$/m.exec(readFileSync("src/main.tsx", "utf8"));
    assert.equal(first?.[1], "../vendor/ewo/elements/sheet.js");
    const page = readFileSync("index.html", "utf8");
    assert.ok(page.indexOf('src="/src/main.tsx"') < page.indexOf('src="/_f"'));
  });

  test("the page asks for the script, and the offline worker leaves it alone", () => {
    assert.match(readFileSync("index.html", "utf8"), /<script src="\/_f" defer><\/script>/);
    assert.match(readFileSync("public/sw.js", "utf8"), /pathname === "\/_f"\) return;/);
  });
});
