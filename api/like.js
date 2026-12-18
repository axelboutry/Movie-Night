// GET /api/like?id=603&services=netflix&time=mid&skip=horror&kids=0&anywhere=0&decades=1990
// Movies like the one you picked, that fit tonight.
import { handler } from "../lib/respond.js";
import { likeThis } from "../lib/tmdb.js";

export default handler((q) => likeThis(q), { cacheSeconds: 6 * 3600 });
