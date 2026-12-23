// Production server: the built page from ../dist for every address the app has, and the forwarders for
// Census, the visit counter (census.mjs), and for the feedback button (feedback.mjs). Rooms never come here: they live in the visitor's browser, and
// a shared one travels in the link's fragment. No dependencies.
//
//   PORT=3000 HOST=0.0.0.0 node server/server.mjs
//
// PLANUM_CENSUS names Census's ingest (http://census:4901 on the NAS); without it nothing is counted.
// DASHBOARD_URL names Dashboard's apps' port (http://dashboard:8081); without it there's no feedback button.

import http from "node:http";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { createCensus } from "./census.mjs";
import { createFeedback } from "./feedback.mjs";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const DIST = path.resolve(fileURLToPath(new URL("../dist", import.meta.url)));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
};
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".glb"]);

/** The app's routes (src/routes). Any other page address gets the app too, which says so, with a 404. */
const ROUTES =
  /^\/(?:dashboard|share|rooms(?:\/[^/]+)?|room\/[^/]+|home\/[^/]+(?:\/room\/[^/]+)?)?\/?$/;

const page = await readFile(path.join(DIST, "index.html"), "utf8");

// The page's inline script (src/boot.js, written in by the build) is allowed by its hash, taken from
// the file itself, so a rebuild needs no change here.
const inline = [
  ...page.matchAll(/<script(?![^>]*\s(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/gi),
].map(([, code]) => `'sha256-${createHash("sha256").update(code, "utf8").digest("base64")}'`);

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  // https only from the first secure visit on (browsers ignore it over plain http).
  "strict-transport-security": "max-age=31536000",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  "content-security-policy": [
    "default-src 'self'",
    `script-src ${["'self'", ...inline].join(" ")}`,
    // React and the dialogs set style attributes and add <style> elements.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // three.js reads a model's own textures through blob: addresses.
    "connect-src 'self' blob: data:",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; "),
};

/**
 * Vite fingerprints everything under /assets/, so those are kept forever, and the furniture models never
 * change in place. Every other file keeps its name across deploys and is revalidated, which matters
 * most for sw.js: behind Cloudflare, a file with no Cache-Control is held at the edge for hours, and a
 * new service worker wouldn't reach anyone.
 */
function cacheControl(pathname) {
  if (pathname.startsWith("/assets/")) return "public, max-age=31536000, immutable";
  if (pathname.startsWith("/models/")) return "public, max-age=604800";
  return "no-cache";
}

const census = createCensus({ target: process.env.PLANUM_CENSUS ?? "", site: "planum" });
const feedback = createFeedback({ target: process.env.DASHBOARD_URL ?? "", site: "planum" });

const compress = {
  // Quality 5: close to the best size at a fraction of the time, which the NAS's CPU notices.
  br: (raw) =>
    promisify(zlib.brotliCompress)(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: (raw) => promisify(zlib.gzip)(raw),
};
/** Compressed bodies by file and encoding. The files don't change while the server runs. */
const compressed = new Map();

function encodingFor(req, ext) {
  if (!COMPRESSIBLE.has(ext)) return null;
  const accept = req.headers["accept-encoding"] ?? "";
  return /\bbr\b/.test(accept) ? "br" : /\bgzip\b/.test(accept) ? "gzip" : null;
}

async function resolveFile(pathname) {
  let file;
  try {
    file = path.join(DIST, path.normalize(decodeURIComponent(pathname)));
  } catch {
    return null;
  }
  if (!file.startsWith(DIST + path.sep)) return null;
  try {
    const info = await stat(file);
    return info.isFile() ? { file, size: info.size, mtime: info.mtime } : null;
  } catch {
    return null;
  }
}

async function sendFile(req, res, { file, size, mtime }, pathname, status = 200) {
  const ext = path.extname(file);
  const headers = {
    "content-type": MIME[ext] ?? "application/octet-stream",
    "cache-control": cacheControl(pathname),
    "last-modified": mtime.toUTCString(),
  };
  if (COMPRESSIBLE.has(ext)) headers.vary = "accept-encoding";
  const encoding = encodingFor(req, ext);
  if (encoding) {
    const key = `${encoding}:${file}`;
    if (!compressed.has(key)) {
      const made = readFile(file).then(compress[encoding]);
      compressed.set(key, made);
      made.catch(() => compressed.delete(key));
    }
    const body = await compressed.get(key);
    res.writeHead(status, {
      ...headers,
      "content-encoding": encoding,
      "content-length": body.length,
    });
    res.end(req.method === "HEAD" ? undefined : body);
    return;
  }
  res.writeHead(status, { ...headers, "content-length": size });
  if (req.method === "HEAD") res.end();
  else createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    if (pathname === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain" }).end("ok");
      return;
    }
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (await census(req, res)) return;
    if (await feedback(req, res)) return;
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }

    const found = pathname === "/" ? null : await resolveFile(pathname);
    if (found) return await sendFile(req, res, found, pathname);
    // A missing file stays a plain 404: an old /assets/ name after a deploy must never get the page,
    // which the service worker would then keep under a script's address.
    if (!ROUTES.test(pathname) && path.extname(pathname)) {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
      return;
    }
    const index = await resolveFile("/index.html");
    await sendFile(req, res, index, "/index.html", ROUTES.test(pathname) ? 200 : 404);
  } catch (error) {
    if (error instanceof TypeError && error.code === "ERR_INVALID_URL") {
      res.writeHead(400).end();
      return;
    }
    console.error(error);
    if (!res.headersSent) res.writeHead(500).end("Internal error");
    else res.destroy();
  }
});

// Docker stops containers with SIGTERM, which Node ignores as PID 1 unless handled; without this every
// update waits out the 10 s grace period.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
    setTimeout(() => process.exit(0), 2000).unref();
  });
}

server.listen(PORT, HOST, () => {
  console.log(`Planum listening on http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
});
