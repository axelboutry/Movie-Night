// GET /api/shelves?services=netflix,hulu: the New releases wall, one shelf per genre.
import { handler } from "../lib/respond.js";
import { newShelves } from "../lib/tmdb.js";

export default handler((q) => newShelves(q), { cacheSeconds: 6 * 3600 });
