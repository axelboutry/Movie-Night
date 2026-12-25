// GET /api/search?q=dune: title search, used to look up a movie and to mark movies as seen.
import { handler } from "../lib/respond.js";
import { search } from "../lib/tmdb.js";

export default handler((q) => search(q.q), { cacheSeconds: 6 * 3600 });
