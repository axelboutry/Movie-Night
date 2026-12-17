// GET /api/movie?id=123: one movie with runtime, US streaming services and trailer.
import { handler } from "../lib/respond.js";
import { details } from "../lib/tmdb.js";

export default handler((q) => details(q.id), { cacheSeconds: 12 * 3600 });
