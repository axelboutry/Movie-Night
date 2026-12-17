// Local preview: `npm run dev`, then open http://localhost:3000.
// Serves the static files and the /api functions the same way Vercel does.
// Reads TMDB_API_KEY from a .env file next to this one, if there is one.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
if (existsSync(join(root, ".env"))) {
  for (const line of readFileSync(join(root, ".env"), "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const port = Number(process.env.PORT) || 3000;

http.createServer(async (req, res) => {
  const path = new URL(req.url, "http://local").pathname;
  try {
    const api = path.match(/^\/api\/([a-z]+)$/);
    if (api) {
      const mod = await import(`./api/${api[1]}.js`);
      return mod.default(req, res);
    }
    const file = normalize(join(root, path === "/" ? "index.html" : path));
    if (!file.startsWith(root)) throw new Error("outside");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
}).listen(port, () => console.log(`Movie night running at http://localhost:${port}`));
