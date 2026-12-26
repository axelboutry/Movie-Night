// GET /api/names?kind=movie&part=1 (or kind=tv, kind=people): well-known titles or people, for catching typos in the search.
import { handler } from "../lib/respond.js";
import { names } from "../lib/tmdb.js";

export default handler((q) => names(q), { cacheSeconds: 24 * 3600 });
