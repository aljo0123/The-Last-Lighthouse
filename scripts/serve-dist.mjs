// Serves the production build from `dist/` under a nested path so the
// production bundle can be verified the way a game portal actually hosts it
// (a subdirectory, not the origin root). Any request that falls outside the
// mount point is answered with 404, which is how absolute-path mistakes in the
// build surface as failed requests in the test run.
//
// Usage: node scripts/serve-dist.mjs [port] [mountPath]
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const distRoot = join(projectRoot, "dist");
const port = Number(process.argv[2] ?? 4174);
const mountPath = `/${(process.argv[3] ?? "game").replace(/^\/+|\/+$/g, "")}`;

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

if (!existsSync(distRoot)) {
  console.error(`dist/ not found at ${distRoot}. Run "npm run build" first.`);
  process.exit(1);
}

function resolveRequestPath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const withoutMount = decoded.startsWith(mountPath)
    ? decoded.slice(mountPath.length)
    : decoded;

  if (withoutMount === "" || withoutMount === "/" || withoutMount === "/index.html") {
    return join(distRoot, "index.html");
  }

  const candidate = join(distRoot, normalize(withoutMount).replace(/^([/\\])+/, ""));
  if (!candidate.startsWith(distRoot + sep) && candidate !== distRoot) {
    return null;
  }

  if (existsSync(candidate) && statSync(candidate).isFile()) {
    return candidate;
  }

  return null;
}

const server = createServer((request, response) => {
  const filePath = resolveRequestPath(request.url ?? "/");

  if (!filePath) {
    console.error(`404 ${request.method} ${request.url}`);
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("not found");
    return;
  }

  response.writeHead(200, {
    "content-type": CONTENT_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream",
    "cache-control": "no-store"
  });
  createReadStream(filePath).pipe(response);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`serving ${distRoot} at http://127.0.0.1:${port}${mountPath}/`);
});
