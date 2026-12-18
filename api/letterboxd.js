// GET /api/letterboxd?user=name: recent films from a member's public Letterboxd feed.
import { handler } from "../lib/respond.js";
import { feed } from "../lib/letterboxd.js";

export default handler((q) => feed(q.user), { cacheSeconds: 900 });
