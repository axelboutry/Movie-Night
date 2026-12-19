// GET /api/movies?services=netflix,prime&kind=movie&want=comedy,action&match=all&skip=romance&rmin=60&rmax=150&kids=1&page=1
// Add lite=1 for posters and titles only (faster), used for counts and the seen-it grid.
import { handler } from "../lib/respond.js";
import { discover } from "../lib/tmdb.js";

export default handler((q) => discover(q, { full: q.lite !== "1" }), { cacheSeconds: 6 * 3600 });
