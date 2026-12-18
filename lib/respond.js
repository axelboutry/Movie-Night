// Shared wrapper for the /api functions: reads the query, sends JSON, caches on Vercel's CDN.
import { ConfigError } from "./tmdb.js";

export function handler(run, { cacheSeconds = 3600 } = {}) {
  return async (req, res) => {
    const q = Object.fromEntries(new URL(req.url, "http://local").searchParams);
    try {
      const input = req.method === "POST" ? await readJson(req) : null;
      const body = await run(q, input);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", cacheSeconds ? `public, s-maxage=${cacheSeconds}, stale-while-revalidate=86400` : "no-store");
      res.statusCode = 200;
      res.end(JSON.stringify(body));
    } catch (e) {
      const status = e instanceof ConfigError ? 503 : e instanceof RangeError ? 400 : 502;
      if (status === 502) console.error(e);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.statusCode = status;
      res.end(JSON.stringify({ error: e.message, setup: e instanceof ConfigError }));
    }
  };
}

// Vercel parses JSON bodies itself; the local dev server doesn't.
async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 512e3) throw new RangeError("That's too much at once.");
  }
  try { return JSON.parse(raw || "{}"); } catch { throw new RangeError("Couldn't read that."); }
}
