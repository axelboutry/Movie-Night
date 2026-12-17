// Shared wrapper for the /api functions: reads the query, sends JSON, caches on Vercel's CDN.
import { ConfigError } from "./tmdb.js";

export function handler(run, { cacheSeconds = 3600 } = {}) {
  return async (req, res) => {
    const q = Object.fromEntries(new URL(req.url, "http://local").searchParams);
    try {
      const body = await run(q);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", `public, s-maxage=${cacheSeconds}, stale-while-revalidate=86400`);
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
